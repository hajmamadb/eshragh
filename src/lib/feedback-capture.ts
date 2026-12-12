import { domToCanvas } from 'modern-screenshot';
import { AppPageDefinition } from './routes';
import { FeedbackElementRect } from '../types/feedback';

export interface CapturedTargetContext {
  targetCode: string;
  pageKey: string;
  pageTitle: string;
  pageUrl: string;
  moduleName: string;
  componentName: string;
  sectionName: string;
  elementSelector: string;
  elementTag: string;
  elementText: string;
  elementRect: FeedbackElementRect | null;
  viewportWidth: number;
  viewportHeight: number;
}

function slugToken(raw: string, fallback: string, maxLen = 16): string {
  const ascii = raw
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  if (ascii.length >= 2) {
    return ascii.slice(0, maxLen);
  }
  return fallback;
}

function shortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(0, 4);
}

function extractReactComponentName(el: HTMLElement | null): string {
  let cur: HTMLElement | null = el;
  const genericNames = new Set([
    'div',
    'span',
    'button',
    'a',
    'input',
    'svg',
    'path',
    'Fragment',
    'Suspense',
    'Provider',
    'Consumer',
    'ContextProvider',
    'MotionComponent',
    'Anonymous',
    'App',
  ]);

  while (cur) {
    const keys = Object.keys(cur as unknown as Record<string, unknown>);
    const fiberKey = keys.find(
      (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
    );
    if (fiberKey) {
      let fiber = (cur as unknown as Record<string, unknown>)[fiberKey] as
        | {
            type?: unknown;
            return?: unknown;
          }
        | undefined;
      let steps = 0;
      while (fiber && steps < 40) {
        const fType = fiber.type as
          | { displayName?: string; name?: string }
          | string
          | undefined;
        if (fType && typeof fType !== 'string') {
          const name = fType.displayName || fType.name || '';
          if (
            name &&
            /^[A-Z][A-Za-z0-9_]{2,}$/.test(name) &&
            !genericNames.has(name) &&
            !name.startsWith('Lucide')
          ) {
            return name;
          }
        }
        fiber = fiber.return as typeof fiber;
        steps += 1;
      }
      break;
    }
    cur = cur.parentElement;
  }
  return '';
}

function buildCssSelector(el: HTMLElement | null): string {
  if (!el) return 'body';
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  let depth = 0;
  while (cur && cur !== document.body && depth < 5) {
    const tag = cur.tagName.toLowerCase();
    if (cur.id && /^[A-Za-z0-9_-]{1,40}$/.test(cur.id)) {
      parts.unshift(`${tag}#${cur.id}`);
      break;
    }
    const sectionAttr = cur.getAttribute('data-eshragh-section');
    const moduleAttr = cur.getAttribute('data-eshragh-module');
    if (sectionAttr) {
      parts.unshift(`${tag}[data-section="${sectionAttr}"]`);
    } else if (moduleAttr) {
      parts.unshift(`${tag}[data-module="${moduleAttr}"]`);
    } else {
      const parent = cur.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter(
          (c) => c.tagName === cur!.tagName
        );
        const idx = siblings.indexOf(cur) + 1;
        parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${idx})` : tag);
      } else {
        parts.unshift(tag);
      }
    }
    cur = cur.parentElement;
    depth += 1;
  }
  return parts.join(' > ') || 'body';
}

function findNearestSectionLabel(el: HTMLElement | null): {
  moduleAttr: string;
  sectionAttr: string;
  sectionLabel: string;
} {
  let moduleAttr = '';
  let sectionAttr = '';
  let sectionLabel = '';
  let cur: HTMLElement | null = el;
  let steps = 0;

  while (cur && cur !== document.body && steps < 12) {
    if (!sectionAttr) {
      const s = cur.getAttribute('data-eshragh-section');
      if (s) sectionAttr = s.trim();
    }
    if (!moduleAttr) {
      const m = cur.getAttribute('data-eshragh-module');
      if (m) moduleAttr = m.trim();
    }
    if (!sectionLabel) {
      const aria = cur.getAttribute('aria-label')?.trim();
      const titleAttr = cur.getAttribute('title')?.trim();
      if (aria && aria.length >= 2 && aria.length <= 80) {
        sectionLabel = aria;
      } else if (titleAttr && titleAttr.length >= 2 && titleAttr.length <= 80) {
        sectionLabel = titleAttr;
      } else if (
        ['SECTION', 'ARTICLE', 'HEADER', 'NAV', 'ASIDE', 'MAIN', 'FORM', 'DIALOG'].includes(
          cur.tagName
        )
      ) {
        const heading = cur.querySelector('h1, h2, h3, h4');
        const hText = heading?.textContent?.replace(/\s+/g, ' ').trim();
        if (hText && hText.length >= 2 && hText.length <= 80) {
          sectionLabel = hText;
        }
      }
    }
    cur = cur.parentElement;
    steps += 1;
  }

  return { moduleAttr, sectionAttr, sectionLabel };
}

export function inspectFeedbackTarget(
  target: EventTarget | null,
  clickX: number,
  clickY: number,
  pageMeta: AppPageDefinition
): CapturedTargetContext {
  const el =
    target instanceof HTMLElement
      ? target
      : target instanceof SVGElement
      ? (target.closest('*') as HTMLElement | null)
      : document.body;

  const rectObj = el ? el.getBoundingClientRect() : null;
  const elementRect: FeedbackElementRect | null = rectObj
    ? {
        x: Math.round(rectObj.left),
        y: Math.round(rectObj.top),
        width: Math.round(rectObj.width),
        height: Math.round(rectObj.height),
        clickX: Math.round(clickX),
        clickY: Math.round(clickY),
      }
    : null;

  const { moduleAttr, sectionAttr, sectionLabel } = findNearestSectionLabel(el);
  const componentName = extractReactComponentName(el) || moduleAttr || pageMeta.code;
  const moduleName = moduleAttr || componentName || pageMeta.moduleGroup;
  const rawText = (el?.innerText || el?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  const sectionName =
    sectionLabel ||
    sectionAttr ||
    (rawText ? rawText.slice(0, 48) : '') ||
    el?.tagName.toLowerCase() ||
    'بخش صفحه';

  const elementSelector = buildCssSelector(el);
  const elementTag = (el?.tagName || 'body').toLowerCase();

  const pageToken = slugToken(pageMeta.code, 'PAGE', 10);
  const modToken = slugToken(moduleName, 'MOD', 14);
  const secToken = slugToken(sectionAttr || elementTag, 'SEC', 12);
  const sigHash = shortHash(
    `${pageMeta.pageKey}|${moduleName}|${componentName}|${elementSelector}`
  );
  const targetCode = `ESH:${pageToken}:${modToken}:${secToken}-${sigHash}`;

  return {
    targetCode,
    pageKey: pageMeta.pageKey,
    pageTitle: pageMeta.titleFa,
    pageUrl: window.location.href,
    moduleName,
    componentName,
    sectionName,
    elementSelector,
    elementTag,
    elementText: rawText,
    elementRect,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  };
}

function drawTargetMarkerOverlay(
  ctx: CanvasRenderingContext2D,
  rect: FeedbackElementRect | null,
  scaleX: number,
  scaleY: number,
  targetCode: string
): void {
  if (rect && rect.width > 0 && rect.height > 0) {
    const x = Math.max(2, rect.x * scaleX);
    const y = Math.max(2, rect.y * scaleY);
    const w = Math.min(ctx.canvas.width - x - 2, Math.max(18, rect.width * scaleX));
    const h = Math.min(ctx.canvas.height - y - 2, Math.max(18, rect.height * scaleY));

    // Semi-transparent red highlight border around target element
    ctx.save();
    ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 4]);
    ctx.strokeRect(x, y, w, h);

    // Pin dot at exact click/touch point
    const cx = Math.max(10, Math.min(ctx.canvas.width - 10, rect.clickX * scaleX));
    const cy = Math.max(10, Math.min(ctx.canvas.height - 10, rect.clickY * scaleY));
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#DC2626';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Watermark badge with targetCode at bottom-left
  ctx.save();
  ctx.font = 'bold 13px monospace';
  const label = ` ${targetCode} `;
  const metrics = ctx.measureText(label);
  const bw = metrics.width + 16;
  const bh = 26;
  const bx = 12;
  const by = ctx.canvas.height - bh - 12;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx, by, bw, bh);
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 8, by + bh / 2);
  ctx.restore();
}

export async function captureAnnotatedViewportScreenshot(
  context: CapturedTargetContext
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const vw = Math.max(320, window.innerWidth);
  const vh = Math.max(320, window.innerHeight);
  const maxOutWidth = 1280;
  const outScale = Math.min(1, maxOutWidth / vw);
  const outW = Math.round(vw * outScale);
  const outH = Math.round(vh * outScale);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return null;

  try {
    const fullCanvas = await domToCanvas(document.documentElement, {
      scale: outScale,
      width: vw,
      height: vh,
      backgroundColor: '#F8FAFC',
      filter: (node) => {
        if (node instanceof HTMLElement && node.dataset.feedbackIgnore === 'true') {
          return false;
        }
        return true;
      },
      style: {
        transform: `translate(${-window.scrollX}px, ${-window.scrollY}px)`,
        transformOrigin: 'top left',
      },
    });

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(fullCanvas, 0, 0, outW, outH);
    drawTargetMarkerOverlay(ctx, context.elementRect, outScale, outScale, context.targetCode);

    return {
      dataUrl: outCanvas.toDataURL('image/jpeg', 0.84),
      width: outW,
      height: outH,
    };
  } catch (err) {
    console.warn('[Feedback] Primary domToCanvas failed, using contextual snapshot fallback:', err);
    // Fallback schematic capture so screenshot is always attached with exact metadata
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, outW, outH);
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`Eshragh Snapshot — ${context.pageKey}`, 24, 42);
    ctx.font = '13px monospace';
    ctx.fillStyle = '#334155';
    ctx.fillText(`Code: ${context.targetCode}`, 24, 72);
    ctx.fillText(`URL: ${context.pageUrl.slice(0, 95)}`, 24, 96);
    ctx.fillText(`Selector: ${context.elementSelector.slice(0, 95)}`, 24, 120);
    drawTargetMarkerOverlay(ctx, context.elementRect, outScale, outScale, context.targetCode);

    return {
      dataUrl: outCanvas.toDataURL('image/png'),
      width: outW,
      height: outH,
    };
  }
}
