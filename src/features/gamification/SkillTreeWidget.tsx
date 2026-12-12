import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  FileUp,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  SKILL_LEVEL_LABELS,
  VERIFIED_SKILL_LEVEL_LABELS,
} from '../../gamification/field-catalog';
import {
  SkillProficiencyLevel,
  UserGamificationProfile,
  UserSkillRecord,
} from '../../gamification/types';
import { toPersianDigits } from '../../lib/normalization';
import { upsertUserSkill } from '../../services/gamification.service';
import { loadActiveRoleBank } from '../../services/role.service';
import { useRoleSkillsCatalog } from '../../services/role-skills.service';

interface SkillTreeWidgetProps {
  profile: UserGamificationProfile;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const LEVELS: SkillProficiencyLevel[] = [1, 2, 3, 4];

export const SkillTreeWidget: React.FC<SkillTreeWidgetProps> = ({ profile, onNotify }) => {
  const { roleBank: dbRoleBank } = useRoleSkillsCatalog();
  const roleBank = useMemo(() => dbRoleBank || loadActiveRoleBank(), [dbRoleBank]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>(roleBank.roles[0]?.id || 'role-01');
  const [selectedDomainId, setSelectedDomainId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [evidenceSkillId, setEvidenceSkillId] = useState<string | null>(null);
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');

  const activeRole = useMemo(
    () => roleBank.roles.find((r) => r.id === selectedRoleId) || roleBank.roles[0],
    [roleBank.roles, selectedRoleId]
  );

  const userSkillMap = useMemo(() => {
    const map = new Map<string, UserSkillRecord>();
    for (const s of profile.skills) {
      map.set(s.skillId, s);
      map.set(s.skillTitle, s);
    }
    return map;
  }, [profile.skills]);

  const verifiedCount = profile.skills.filter((s) => s.verificationStatus === 'verified').length;
  const documentedCount = profile.skills.filter((s) => s.verificationStatus === 'documented').length;

  const handleAddOrDeclareSkill = async (params: {
    roleId: string;
    roleTitle: string;
    domainId: string;
    domainTitle: string;
    specialtyId: string;
    specialtyTitle: string;
    skillId: string;
    skillTitle: string;
    declaredLevel: SkillProficiencyLevel;
  }) => {
    const existing = userSkillMap.get(params.skillId) || userSkillMap.get(params.skillTitle);
    const now = new Date().toISOString();
    const record: UserSkillRecord = existing
      ? {
          ...existing,
          declaredLevel: params.declaredLevel,
          updatedAt: now,
        }
      : {
          id: `sk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...params,
          verifiedLevel: 0,
          verificationStatus: 'self_declared',
          evidenceItems: [],
          updatedAt: now,
        };

    await upsertUserSkill(
      profile.userId,
      record,
      existing ? 'SkillLevelDeclared' : 'SkillAdded',
      'self_declared'
    );
    onNotify(
      'success',
      existing
        ? `سطح خوداظهاری «${params.skillTitle}» به «${SKILL_LEVEL_LABELS[params.declaredLevel]}» به‌روزرسانی شد`
        : `مهارت «${params.skillTitle}» به درخت مهارت شما اضافه شد`,
      'توجه: سطح اظهارشده از سطح احرازشده متمایز است؛ برای احراز رسمی نمونه‌کار ارسال کنید.'
    );
  };

  const handleSubmitEvidence = async (skill: UserSkillRecord) => {
    if (!evidenceTitle.trim()) {
      onNotify('error', 'عنوان نمونه‌کار یا مدرک الزامی است');
      return;
    }
    const now = new Date().toISOString();
    const updated: UserSkillRecord = {
      ...skill,
      verificationStatus: skill.verificationStatus === 'verified' ? 'verified' : 'documented',
      evidenceItems: [
        ...skill.evidenceItems,
        {
          id: `ev-${Date.now()}`,
          title: evidenceTitle.trim(),
          type: 'portfolio',
          urlOrNote: evidenceUrl.trim() || 'مستند پیوست‌شده',
          submittedAt: now,
          reviewStatus: 'pending',
        },
      ],
      updatedAt: now,
    };
    await upsertUserSkill(profile.userId, updated, 'SkillEvidenceSubmitted', 'documented');
    onNotify(
      'success',
      `نمونه‌کار برای احراز مهارت «${skill.skillTitle}» ثبت شد`,
      'وضعیت مهارت به «مستندشده (در انتظار ارزیابی متخصص)» ارتقا یافت.'
    );
    setEvidenceSkillId(null);
    setEvidenceTitle('');
    setEvidenceUrl('');
  };

  // Search results across all 8 roles & ~300 skills
  const searchMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      roleId: string;
      roleTitle: string;
      domainId: string;
      domainTitle: string;
      specialtyId: string;
      specialtyTitle: string;
      skillId: string;
      skillTitle: string;
    }> = [];
    for (const r of roleBank.roles) {
      for (const d of r.domains) {
        for (const s of d.specialties) {
          for (const t of s.tendencies) {
            if (
              t.title.toLowerCase().includes(q) ||
              s.title.toLowerCase().includes(q) ||
              d.title.toLowerCase().includes(q)
            ) {
              results.push({
                roleId: r.id,
                roleTitle: r.title,
                domainId: d.id,
                domainTitle: d.title,
                specialtyId: s.id,
                specialtyTitle: s.title,
                skillId: t.id,
                skillTitle: t.title,
              });
            }
          }
        }
      }
    }
    return results.slice(0, 20);
  }, [roleBank.roles, search]);

  return (
    <div className="space-y-4">
      {/* Skill Stats Summary (Explicitly Distinguishing Declared vs Verified) */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-[12px] border border-ui-border bg-brand-surface p-2.5 text-center">
          <div className="text-lg font-bold text-brand-primary tabular-nums">
            {toPersianDigits(profile.skills.length)}
          </div>
          <div className="text-[10px] text-status-gray">مهارت ثبت‌شده</div>
        </div>
        <div className="rounded-[12px] border border-status-blue/30 bg-ui-blue-soft/60 p-2.5 text-center">
          <div className="text-lg font-bold text-status-blue tabular-nums">
            {toPersianDigits(documentedCount)}
          </div>
          <div className="text-[10px] text-status-blue font-bold">مستندشده</div>
        </div>
        <div className="rounded-[12px] border border-status-green/30 bg-ui-green-soft/60 p-2.5 text-center">
          <div className="text-lg font-bold text-status-green tabular-nums">
            {toPersianDigits(verifiedCount)}
          </div>
          <div className="text-[10px] text-status-green font-bold">احرازشده رسمی</div>
        </div>
      </div>

      {/* User's Registered Skills with Separate Declared vs Verified Levels */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-brand-primary">مهارت‌های ثبت‌شده من (تفکیک اظهارشده و احرازشده)</h4>
          <span className="text-[10px] text-status-gray">۴ سطح مستقل</span>
        </div>

        {profile.skills.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-ui-border p-3 text-center text-xs text-status-gray">
            هنوز مهارتی انتخاب نکرده‌اید. از درختواره ۸ نقش پایین مهارت‌های خود را انتخاب کنید.
          </div>
        ) : (
          <div className="space-y-2">
            {profile.skills.map((sk) => (
              <div
                key={sk.id}
                className="rounded-[12px] border border-ui-border bg-ui-subtle/40 p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-brand-primary truncate">{sk.skillTitle}</div>
                    <div className="text-[10px] text-status-gray truncate">
                      {sk.roleTitle} ← {sk.domainTitle} ← {sk.specialtyTitle}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      sk.verificationStatus === 'verified'
                        ? 'bg-ui-green-soft text-status-green'
                        : sk.verificationStatus === 'documented'
                        ? 'bg-ui-blue-soft text-status-blue'
                        : 'bg-ui-gray-soft text-status-gray'
                    }`}
                  >
                    {sk.verificationStatus === 'verified'
                      ? '✓ احرازشده'
                      : sk.verificationStatus === 'documented'
                      ? 'مستندشده'
                      : 'خوداظهاری'}
                  </span>
                </div>

                {/* Declared vs Verified Bars */}
                <div className="grid grid-cols-2 gap-2 text-[10px]">
                  <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border">
                    <div className="text-status-gray mb-1">
                      سطح اظهارشده: <b className="text-brand-primary">{SKILL_LEVEL_LABELS[sk.declaredLevel]}</b>
                    </div>
                    <div className="flex gap-1">
                      {LEVELS.map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() =>
                            handleAddOrDeclareSkill({
                              roleId: sk.roleId,
                              roleTitle: sk.roleTitle,
                              domainId: sk.domainId,
                              domainTitle: sk.domainTitle,
                              specialtyId: sk.specialtyId,
                              specialtyTitle: sk.specialtyTitle,
                              skillId: sk.skillId,
                              skillTitle: sk.skillTitle,
                              declaredLevel: lvl,
                            })
                          }
                          title={SKILL_LEVEL_LABELS[lvl]}
                          className={`h-2 flex-1 rounded-full transition-colors ${
                            lvl <= sk.declaredLevel ? 'bg-brand-tertiary' : 'bg-ui-border'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border">
                    <div className="text-status-gray mb-1">
                      سطح احرازشده:{' '}
                      <b className={sk.verifiedLevel > 0 ? 'text-status-green' : 'text-status-gray'}>
                        {VERIFIED_SKILL_LEVEL_LABELS[sk.verifiedLevel]}
                      </b>
                    </div>
                    <div className="flex gap-1">
                      {LEVELS.map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-2 flex-1 rounded-full ${
                            lvl <= sk.verifiedLevel ? 'bg-status-green' : 'bg-ui-border'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Request Verification / Submit Evidence */}
                {sk.verificationStatus !== 'verified' && (
                  <div>
                    {evidenceSkillId === sk.id ? (
                      <div className="space-y-2 rounded-[9px] border border-brand-tertiary/40 bg-brand-surface p-2.5">
                        <input
                          type="text"
                          value={evidenceTitle}
                          onChange={(e) => setEvidenceTitle(e.target.value)}
                          placeholder="عنوان نمونه‌کار یا گواهی..."
                          className="w-full rounded-[7px] border border-ui-border px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={evidenceUrl}
                          onChange={(e) => setEvidenceUrl(e.target.value)}
                          placeholder="لینک نمونه‌کار یا توضیح ارزیابی (اختیاری)"
                          className="w-full rounded-[7px] border border-ui-border px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSubmitEvidence(sk)}
                            className="flex-1 h-8 rounded-[7px] bg-brand-primary text-[11px] font-bold text-brand-surface"
                          >
                            ثبت نمونه‌کار و درخواست احراز
                          </button>
                          <button
                            type="button"
                            onClick={() => setEvidenceSkillId(null)}
                            className="h-8 rounded-[7px] border border-ui-border px-3 text-[11px]"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEvidenceSkillId(sk.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-primary hover:underline"
                      >
                        <FileUp className="h-3.5 w-3.5 text-brand-tertiary" />
                        <span>ارائه نمونه‌کار و درخواست احراز مهارت</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Interactive 8-Role Gamified Skill Tree Explorer */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-3">
        <div>
          <h4 className="text-xs font-bold text-brand-primary">
            کاوشگر درختواره مهارتی (۸ نقش تخصصی ← حوزه‌ها ← تخصص‌ها ← {toPersianDigits(roleBank.totalRows)} مهارت)
          </h4>
          <p className="text-[11px] text-status-gray">
            مهارت‌های خود را از شاخه‌های رسمی انتخاب و خودارزیابی کنید.
          </p>
        </div>

        {/* Quick Search */}
        <div className="relative">
          <Search className="h-4 w-4 text-status-gray absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جست‌وجوی سریع در بیش از ۳۰۰ مهارت..."
            className="w-full rounded-[10px] border border-ui-border bg-ui-subtle/40 ps-9 pe-3 py-2 text-xs"
          />
        </div>

        {search.trim() ? (
          <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
            {searchMatches.length === 0 ? (
              <div className="text-center text-xs text-status-gray py-3">مهارتی با این عنوان یافت نشد.</div>
            ) : (
              searchMatches.map((m) => {
                const owned = userSkillMap.has(m.skillId) || userSkillMap.has(m.skillTitle);
                return (
                  <div
                    key={m.skillId}
                    className="flex items-center justify-between gap-2 rounded-[9px] border border-ui-border bg-ui-subtle/30 px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-brand-primary truncate">{m.skillTitle}</div>
                      <div className="text-[10px] text-status-gray truncate">
                        {m.roleTitle} ← {m.domainTitle} ← {m.specialtyTitle}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={owned}
                      onClick={() => handleAddOrDeclareSkill({ ...m, declaredLevel: 2 })}
                      className={`shrink-0 rounded-[8px] px-2.5 py-1 text-[11px] font-bold ${
                        owned
                          ? 'bg-ui-green-soft text-status-green'
                          : 'bg-brand-primary text-brand-surface'
                      }`}
                    >
                      {owned ? '✓ ثبت شده' : '+ افزودن'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <>
            {/* 8 Official Roles Pills */}
            <div className="flex flex-wrap gap-1.5">
              {roleBank.roles.map((r) => {
                const active = r.id === activeRole?.id;
                const countInRole = profile.skills.filter((s) => s.roleId === r.id).length;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRoleId(r.id);
                      setSelectedDomainId('');
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      active
                        ? 'border-brand-primary bg-brand-primary text-brand-surface'
                        : 'border-ui-border bg-ui-subtle/40 text-brand-text hover:bg-ui-primary-soft'
                    }`}
                  >
                    {r.title}
                    {countInRole > 0 && ` (${toPersianDigits(countInRole)})`}
                  </button>
                );
              })}
            </div>

            {/* Domains -> Specialties -> Skills Tree */}
            {activeRole && (
              <div className="space-y-2 max-h-[300px] overflow-y-auto pe-1">
                {activeRole.domains.map((dom) => {
                  const isOpen = selectedDomainId === dom.id || activeRole.domains.length === 1;
                  return (
                    <div
                      key={dom.id}
                      className="rounded-[10px] border border-ui-border bg-ui-subtle/30 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDomainId(isOpen ? '' : dom.id)}
                        className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                      >
                        <span>
                          {dom.title} ({toPersianDigits(dom.specialties.length)} تخصص)
                        </span>
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 text-brand-tertiary" />
                        ) : (
                          <ChevronLeft className="h-4 w-4 text-status-gray" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="border-t border-ui-border bg-brand-surface p-2.5 space-y-2.5">
                          {dom.specialties.map((sp) => (
                            <div key={sp.id} className="space-y-1.5">
                              <div className="text-[11px] font-bold text-brand-tertiary">
                                {sp.title}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {sp.tendencies.map((t) => {
                                  const owned = userSkillMap.get(t.id) || userSkillMap.get(t.title);
                                  return (
                                    <button
                                      key={t.id}
                                      type="button"
                                      onClick={() =>
                                        handleAddOrDeclareSkill({
                                          roleId: activeRole.id,
                                          roleTitle: activeRole.title,
                                          domainId: dom.id,
                                          domainTitle: dom.title,
                                          specialtyId: sp.id,
                                          specialtyTitle: sp.title,
                                          skillId: t.id,
                                          skillTitle: t.title,
                                          declaredLevel: owned?.declaredLevel || 2,
                                        })
                                      }
                                      className={`inline-flex items-center gap-1 rounded-[8px] border px-2 py-1 text-[11px] transition-colors ${
                                        owned?.verificationStatus === 'verified'
                                          ? 'border-status-green/40 bg-ui-green-soft font-bold text-status-green'
                                          : owned
                                          ? 'border-brand-primary/40 bg-ui-primary-soft font-bold text-brand-primary'
                                          : 'border-ui-border bg-ui-subtle/40 text-brand-text hover:border-brand-primary'
                                      }`}
                                    >
                                      {owned?.verificationStatus === 'verified' ? (
                                        <ShieldCheck className="h-3 w-3" />
                                      ) : owned ? (
                                        <CheckCircle2 className="h-3 w-3" />
                                      ) : (
                                        <Plus className="h-3 w-3" />
                                      )}
                                      <span>{t.title}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
