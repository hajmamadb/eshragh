import React, { useEffect, useRef, useState } from 'react';
import { Check, Pencil, RotateCcw, Save, X } from 'lucide-react';
import { saveUiContentConfig, useUiContent } from '../../hooks/useUiContent';
import type { AppPageDefinition } from '../../lib/routes';
import type { PageTextOverrideEntry } from '../../types/evaluation-policy';

interface DeveloperInlineTextEditorProps {
  pageMeta: AppPageDefinition;
  currentUser?: {
    fullName?: string;
    phone?: string;
  } | null;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const DEVELOPER_PHONES = new Set(['09112713098', '989112713098', '+989112713098']);

function normalizePhoneDigits(phone?: string): string {
  const digits = String(phone || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\D/g, '');
  if (digits.startsWith('98') && digits.length === 12) return `0${digits.slice(2)}`;
  return digits;
}

function getCanonicalPageKey(pathname: string): string {
  const p = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  if (p.startsWith('/admin')) return '/admin';
  return p;
}

function detectElementType(el: HTMLElement): PageTextOverrideEntry['elementType'] {
  const tag = el.tagName.toLowerCase();
  if (/^h[1-6]$/.test(tag)) return 'heading';
  if (tag === 'button' || tag === 'a' || el.closest('button, a')) return 'button';
  if (tag === 'p') return 'paragraph';
  if (tag === 'label' || tag === 'th') return 'label';
  return 'other';
}

function getDirectOrLeafText(el: HTMLElement): string {
  // Prefer direct non-empty text node if element has children (e.g. icon + text)
  const directText = Array.from(el.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent || '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (directText) return directText;
  return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
}

function applyOverridesToDom(overrides: PageTextOverrideEntry[], currentPath: string): void {
  const root = document.getElementById('root');
  if (!root || overrides.length === 0) return;

  const activeOverrides = overrides.filter(
    (o) =>
      o.originalText &&
      o.customText !== undefined &&
      (o.pageKey === '*' || o.pageKey === currentPath || o.pageKey === window.location.pathname)
  );
  if (activeOverrides.length === 0) return;

  const byOriginal = new Map<string, string>();
  for (const ov of activeOverrides) {
    byOriginal.set(ov.originalText.trim(), ov.customText);
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    const parent = node.parentElement;
    if (
      parent &&
      !parent.closest('[data-dev-editor-ignore="true"]') &&
      !['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE'].includes(parent.tagName)
    ) {
      const currentTrimmed = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (currentTrimmed) {
        const storedOrig = parent.getAttribute('data-eshragh-orig-text');
        const lookupKey = storedOrig || currentTrimmed;
        const replacement = byOriginal.get(lookupKey);
        if (replacement !== undefined && currentTrimmed !== replacement) {
          if (!storedOrig) {
            parent.setAttribute('data-eshragh-orig-text', currentTrimmed);
          }
          node.textContent = replacement;
        }
      }
    }
    node = walker.nextNode();
  }
}

export const DeveloperInlineTextEditor: React.FC<DeveloperInlineTextEditorProps> = ({
  pageMeta,
  currentUser,
  onNotify,
}) => {
  const uiContent = useUiContent();
  const isDeveloper = DEVELOPER_PHONES.has(normalizePhoneDigits(currentUser?.phone));

  const [editMode, setEditMode] = useState(false);
  const [hoveredRect, setHoveredRect] = useState<DOMRect | null>(null);
  const [editingTarget, setEditingTarget] = useState<{
    element: HTMLElement;
    originalText: string;
    currentText: string;
    elementType: PageTextOverrideEntry['elementType'];
    existingId?: string;
    scope: 'page' | 'global';
  } | null>(null);
  const [draftText, setDraftText] = useState('');
  const [saving, setSaving] = useState(false);

  const overrides = uiContent.pageOverrides || [];
  const currentPageKey = getCanonicalPageKey(window.location.pathname);

  // 1. Apply overrides live to DOM for ALL users whenever route/DOM/overrides change
  const applyTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const runApply = () => {
      applyOverridesToDom(overrides, getCanonicalPageKey(window.location.pathname));
    };
    runApply();

    const root = document.getElementById('root');
    if (!root || overrides.length === 0) return;

    const observer = new MutationObserver(() => {
      if (applyTimerRef.current) window.clearTimeout(applyTimerRef.current);
      applyTimerRef.current = window.setTimeout(runApply, 80);
    });
    observer.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (applyTimerRef.current) window.clearTimeout(applyTimerRef.current);
    };
  }, [overrides, pageMeta.pageKey]);

  // 2. Developer Edit Mode hover & click interception
  useEffect(() => {
    if (!isDeveloper || !editMode) {
      setHoveredRect(null);
      return;
    }

    const pickEditableElement = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof HTMLElement)) return null;
      if (target.closest('[data-dev-editor-ignore="true"]')) return null;

      // If the user directly hovers/clicks a leaf container (like a <div>) that holds direct text, allow editing it directly
      const hasDirectText = Array.from(target.childNodes).some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim().length > 0
      );
      if (
        hasDirectText &&
        !['INPUT', 'TEXTAREA', 'SELECT', 'SCRIPT', 'STYLE', 'CODE'].includes(target.tagName)
      ) {
        const directTxt = getDirectOrLeafText(target);
        if (directTxt && directTxt.length <= 600) {
          return target;
        }
      }

      const candidate = target.closest(
        'h1, h2, h3, h4, h5, h6, p, button, a, label, th, td, li, span, strong, small, em'
      ) as HTMLElement | null;
      if (!candidate || candidate.closest('[data-dev-editor-ignore="true"]')) return null;
      const txt = getDirectOrLeafText(candidate);
      if (!txt || txt.length > 600) return null;
      return candidate;
    };

    const handleMouseMove = (e: MouseEvent) => {
      const el = pickEditableElement(e.target);
      if (el) {
        setHoveredRect(el.getBoundingClientRect());
      } else {
        setHoveredRect(null);
      }
    };

    const handleClickCapture = (e: MouseEvent) => {
      const el = pickEditableElement(e.target);
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();

      const currentText = getDirectOrLeafText(el);
      const storedOrig = el.getAttribute('data-eshragh-orig-text');
      const originalText = storedOrig || currentText;
      const existing = overrides.find(
        (o) =>
          o.originalText.trim() === originalText.trim() &&
          (o.pageKey === currentPageKey || o.pageKey === '*')
      );

      setEditingTarget({
        element: el,
        originalText,
        currentText,
        elementType: detectElementType(el),
        existingId: existing?.id,
        scope: existing?.pageKey === '*' ? 'global' : 'page',
      });
      setDraftText(existing?.customText ?? currentText);
      setHoveredRect(null);
    };

    document.addEventListener('mousemove', handleMouseMove, true);
    document.addEventListener('click', handleClickCapture, true);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove, true);
      document.removeEventListener('click', handleClickCapture, true);
    };
  }, [isDeveloper, editMode, overrides, currentPageKey]);

  if (!isDeveloper) return null;

  const handleSaveOverride = async () => {
    if (!editingTarget) return;
    const trimmedNew = draftText.trim();
    if (!trimmedNew) {
      onNotify('error', 'متن جدید نمی‌تواند خالی باشد');
      return;
    }
    setSaving(true);
    try {
      const targetPageKey = editingTarget.scope === 'global' ? '*' : currentPageKey;
      const targetPageTitle =
        editingTarget.scope === 'global' ? 'همه صفحات سامانه' : pageMeta.titleFa || currentPageKey;

      const entry: PageTextOverrideEntry = {
        id: editingTarget.existingId || `txt-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
        pageKey: targetPageKey,
        pageTitle: targetPageTitle,
        elementType: editingTarget.elementType,
        originalText: editingTarget.originalText.trim(),
        customText: trimmedNew,
        updatedBy: currentUser?.fullName || 'توسعه‌دهنده',
        updatedAt: new Date().toISOString(),
      };

      const nextOverrides = [
        entry,
        ...overrides.filter(
          (o) =>
            o.id !== entry.id &&
            !(o.originalText.trim() === entry.originalText && o.pageKey === entry.pageKey)
        ),
      ];

      await saveUiContentConfig(
        { ...uiContent, pageOverrides: nextOverrides },
        currentUser?.fullName || 'توسعه‌دهنده'
      );

      // Update immediately in DOM
      applyOverridesToDom(nextOverrides, currentPageKey);
      setEditingTarget(null);
      onNotify(
        'success',
        'متن با موفقیت در دیتابیس ذخیره و زنده اعمال شد',
        `صفحه: ${targetPageTitle} · قابل مدیریت در تنظیمات اساسی`
      );
    } catch (err) {
      onNotify('error', 'خطا در ذخیره متن جدید', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreOriginal = async () => {
    if (!editingTarget?.existingId) return;
    setSaving(true);
    try {
      const nextOverrides = overrides.filter((o) => o.id !== editingTarget.existingId);
      await saveUiContentConfig(
        { ...uiContent, pageOverrides: nextOverrides },
        currentUser?.fullName || 'توسعه‌دهنده'
      );
      // Restore DOM text immediately
      const orig = editingTarget.originalText;
      const walker = document.createTreeWalker(editingTarget.element, NodeFilter.SHOW_TEXT);
      let n: Node | null = walker.nextNode();
      while (n) {
        if ((n.textContent || '').trim()) {
          n.textContent = orig;
          break;
        }
        n = walker.nextNode();
      }
      editingTarget.element.removeAttribute('data-eshragh-orig-text');
      setEditingTarget(null);
      onNotify('info', 'متن به حالت اصلی بازگردانی شد');
    } catch (err) {
      onNotify('error', 'خطا در بازگردانی متن', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-dev-editor-ignore="true">
      {/* Hover highlight frame */}
      {editMode && hoveredRect && !editingTarget && (
        <div
          className="pointer-events-none fixed z-[230] rounded-md border-2 border-dashed border-indigo-600 bg-indigo-500/10 transition-all duration-75"
          style={{
            top: hoveredRect.top - 2,
            left: hoveredRect.left - 2,
            width: hoveredRect.width + 4,
            height: hoveredRect.height + 4,
          }}
        >
          <span className="absolute -top-5 right-0 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
            ✎ کلیک برای ویرایش
          </span>
        </div>
      )}

      {/* Top banner when Edit Mode is active */}
      {editMode && (
        <div
          dir="rtl"
          className="fixed top-0 inset-x-0 z-[240] bg-indigo-950 text-white px-4 py-2 shadow-lg flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <Pencil className="h-4 w-4 text-amber-300 shrink-0" />
            <span>
              <strong>حالت ویرایش زنده متون (دولوپر)</strong> فعال است — روی هر تیتر، دکمه، برچسب یا توضیح کلیک کنید تا مستقیم ویرایش و در دیتابیس ذخیره شود.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditMode(false);
              setEditingTarget(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1 font-bold"
          >
            <Check className="h-3.5 w-3.5" />
            پایان ویرایش
          </button>
        </div>
      )}

      {/* Floating Developer Toggle Pill */}
      <button
        type="button"
        onClick={() => setEditMode((v) => !v)}
        title="ویرایش زنده متون دکمه‌ها، تیترها و توضیحات (اختصاصی توسعه‌دهنده)"
        className={`fixed bottom-20 left-4 z-[215] inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold shadow-lg border transition-all ${
          editMode
            ? 'bg-amber-400 text-slate-950 border-amber-500 ring-4 ring-amber-400/30'
            : 'bg-slate-900/90 text-white border-slate-700 hover:bg-indigo-700'
        }`}
      >
        <Pencil className="h-3.5 w-3.5" />
        <span>{editMode ? 'خروج از ویرایش متون' : 'ویرایش زنده متون'}</span>
      </button>

      {/* Inline Edit Modal */}
      {editingTarget && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[250] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Pencil className="h-4 w-4 text-indigo-600" />
                  ویرایش زنده متن در دیتابیس
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  صفحه: <strong>{pageMeta.titleFa}</strong> ({currentPageKey})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                <div className="text-[10px] font-bold text-slate-500 mb-1">متن اصلی سامانه:</div>
                <div className="text-slate-700 leading-5">{editingTarget.originalText}</div>
              </div>

              <label className="block space-y-1">
                <span className="font-bold text-slate-800">متن جدید (ذخیره در دیتابیس و تنظیمات اساسی):</span>
                <textarea
                  rows={editingTarget.originalText.length > 70 ? 4 : 2}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  className="w-full rounded-xl border border-indigo-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
                  autoFocus
                />
              </label>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="dev-text-scope"
                    checked={editingTarget.scope === 'page'}
                    onChange={() =>
                      setEditingTarget((prev) => (prev ? { ...prev, scope: 'page' } : null))
                    }
                  />
                  <span>فقط در همین صفحه ({pageMeta.titleFa})</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="dev-text-scope"
                    checked={editingTarget.scope === 'global'}
                    onChange={() =>
                      setEditingTarget((prev) => (prev ? { ...prev, scope: 'global' } : null))
                    }
                  />
                  <span>در همه صفحات سامانه</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {editingTarget.existingId ? (
                <button
                  type="button"
                  onClick={handleRestoreOriginal}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  بازگردانی به متن اصلی
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTarget(null)}
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleSaveOverride}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'در حال ذخیره...' : 'ذخیره در دیتابیس'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
