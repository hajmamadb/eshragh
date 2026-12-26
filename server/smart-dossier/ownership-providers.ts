import dns from 'node:dns/promises';
import type { OwnershipVerificationProviderType } from '../../src/types/smart-dossier';

export interface OwnershipChallengeContext {
  userPhone: string;
  url: string;
  platform: string;
  code: string;
  providerType: OwnershipVerificationProviderType;
}

export interface OwnershipVerificationResult {
  verified: boolean;
  status: 'verified' | 'pending' | 'pending_human_review' | 'failed' | 'prototype';
  providerType: OwnershipVerificationProviderType;
  observedEvidence: string;
  message: string;
  checkedAt: string;
}

export interface OwnershipVerificationProvider {
  readonly type: OwnershipVerificationProviderType;
  verify(ctx: OwnershipChallengeContext): Promise<OwnershipVerificationResult>;
}

const SAFE_HANDLE_RE = /^[A-Za-z0-9._-]{2,64}$/;

async function fetchTextSafe(url: string, timeoutMs = 7000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; EshraghOwnershipVerifier/1.0)',
        Accept: 'text/html,text/plain,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text.slice(0, 180_000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const websiteMetaTagProvider: OwnershipVerificationProvider = {
  type: 'website_meta_tag',
  async verify(ctx) {
    const checkedAt = new Date().toISOString();
    const html = await fetchTextSafe(ctx.url);
    if (!html) {
      return {
        verified: false,
        status: 'pending',
        providerType: this.type,
        observedEvidence: '',
        message: 'اتصال به صفحه اصلی وب‌سایت برقرار نشد. بررسی واقعی انجام نشد و مالکیت تأیید نشده است.',
        checkedAt,
      };
    }
    const escaped = ctx.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const metaRe = new RegExp(
      `<meta[^>]+name=["']eshragh-verify["'][^>]+content=["']${escaped}["']|<meta[^>]+content=["']${escaped}["'][^>]+name=["']eshragh-verify["']`,
      'i'
    );
    if (metaRe.test(html)) {
      return {
        verified: true,
        status: 'verified',
        providerType: this.type,
        observedEvidence: `meta[name="eshragh-verify"]=${ctx.code} مشاهده شد در ${ctx.url}`,
        message: 'متاتگ احراز مالکیت در صفحه اصلی وب‌سایت مشاهده و تأیید شد.',
        checkedAt,
      };
    }
    return {
      verified: false,
      status: 'failed',
      providerType: this.type,
      observedEvidence: 'متاتگ eshragh-verify با کد صادرشده در HTML صفحه یافت نشد.',
      message: 'کد احراز در متاتگ صفحه اصلی سایت یافت نشد. لطفاً پس از درج تگ دوباره بررسی کنید.',
      checkedAt,
    };
  },
};

export const websiteFileProvider: OwnershipVerificationProvider = {
  type: 'website_file',
  async verify(ctx) {
    const checkedAt = new Date().toISOString();
    try {
      const parsed = new URL(ctx.url);
      const fileUrl = `${parsed.origin}/.well-known/eshragh-verify.txt`;
      const body = await fetchTextSafe(fileUrl);
      if (!body) {
        return {
          verified: false,
          status: 'pending',
          providerType: this.type,
          observedEvidence: `فایل ${fileUrl} قابل دریافت نبود.`,
          message: 'فایل احراز مالکیت روی دامنه قابل خواندن نبود. مالکیت هنوز تأیید نشده است.',
          checkedAt,
        };
      }
      if (body.includes(ctx.code)) {
        return {
          verified: true,
          status: 'verified',
          providerType: this.type,
          observedEvidence: `کد ${ctx.code} در ${fileUrl} مشاهده شد.`,
          message: 'کد احراز در فایل /.well-known/eshragh-verify.txt مشاهده و تأیید شد.',
          checkedAt,
        };
      }
      return {
        verified: false,
        status: 'failed',
        providerType: this.type,
        observedEvidence: `فایل ${fileUrl} فاقد کد ${ctx.code} بود.`,
        message: 'فایل یافت شد اما کد صادرشده در آن وجود نداشت.',
        checkedAt,
      };
    } catch {
      return {
        verified: false,
        status: 'failed',
        providerType: this.type,
        observedEvidence: 'نشانی دامنه نامعتبر است.',
        message: 'نشانی دامنه برای بررسی فایل احراز معتبر نیست.',
        checkedAt,
      };
    }
  },
};

export const dnsTxtProvider: OwnershipVerificationProvider = {
  type: 'dns_txt',
  async verify(ctx) {
    const checkedAt = new Date().toISOString();
    try {
      const hostname = new URL(ctx.url).hostname.replace(/^www\./i, '');
      const records = await dns.resolveTxt(hostname);
      const flat = records.map((chunks) => chunks.join('')).join('\n');
      if (flat.includes(ctx.code)) {
        return {
          verified: true,
          status: 'verified',
          providerType: this.type,
          observedEvidence: `رکورد DNS TXT شامل ${ctx.code} برای ${hostname} مشاهده شد.`,
          message: 'رکورد DNS TXT احراز مالکیت با موفقیت تأیید شد.',
          checkedAt,
        };
      }
      return {
        verified: false,
        status: 'failed',
        providerType: this.type,
        observedEvidence: `کد ${ctx.code} در رکوردهای TXT دامنه ${hostname} یافت نشد.`,
        message: 'کد احراز در رکوردهای DNS TXT دامنه پیدا نشد.',
        checkedAt,
      };
    } catch {
      return {
        verified: false,
        status: 'pending',
        providerType: this.type,
        observedEvidence: 'استعلام DNS TXT در دسترس نبود یا رکوردی برنگشت.',
        message: 'امکان استعلام واقعی DNS TXT برقرار نشد؛ وضعیت در حالت انتظار باقی می‌ماند.',
        checkedAt,
      };
    }
  },
};

export const publicBioCodeProvider: OwnershipVerificationProvider = {
  type: 'public_bio_code',
  async verify(ctx) {
    const checkedAt = new Date().toISOString();
    try {
      const parsed = new URL(ctx.url);
      const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
      const segs = parsed.pathname.split('/').filter(Boolean);
      let targetUrl: string | null = null;
      if (host === 't.me' || host === 'telegram.me') {
        const h = segs[0] === 's' ? segs[1] : segs[0];
        if (h && SAFE_HANDLE_RE.test(h)) targetUrl = `https://t.me/s/${encodeURIComponent(h)}`;
      } else if (host === 'eitaa.com' && segs[0] && SAFE_HANDLE_RE.test(segs[0])) {
        targetUrl = `https://eitaa.com/${encodeURIComponent(segs[0])}`;
      } else if (host === 'ble.ir' && segs[0] && SAFE_HANDLE_RE.test(segs[0])) {
        targetUrl = `https://ble.ir/${encodeURIComponent(segs[0])}`;
      } else if (host === 'aparat.com' && segs[0] && SAFE_HANDLE_RE.test(segs[0])) {
        targetUrl = `https://www.aparat.com/${encodeURIComponent(segs[0])}`;
      } else if (host === 'rubika.ir' && segs[0] && SAFE_HANDLE_RE.test(segs[0])) {
        targetUrl = `https://rubika.ir/${encodeURIComponent(segs[0])}`;
      } else if (host === 'splus.ir' && segs[0] && SAFE_HANDLE_RE.test(segs[0])) {
        targetUrl = `https://splus.ir/${encodeURIComponent(segs[0])}`;
      }

      if (!targetUrl) {
        return {
          verified: false,
          status: 'pending_human_review',
          providerType: this.type,
          observedEvidence: 'پلتفرم در فهرست بررسی خودکار بیوگرافی نیست.',
          message:
            'بررسی خودکار بیوگرافی برای این پلتفرم در دسترس نیست؛ لطفاً اسکرین‌شات پنل مدیریت را برای کارشناس ارسال کنید.',
          checkedAt,
        };
      }

      const html = await fetchTextSafe(targetUrl);
      if (!html) {
        return {
          verified: false,
          status: 'pending',
          providerType: this.type,
          observedEvidence: `صفحه عمومی ${targetUrl} قابل دریافت نبود.`,
          message: 'صفحه عمومی کانال برای مشاهده کد در دسترس نبود؛ وضعیت در انتظار باقی ماند.',
          checkedAt,
        };
      }

      if (html.includes(ctx.code)) {
        return {
          verified: true,
          status: 'verified',
          providerType: this.type,
          observedEvidence: `کد یکتای ${ctx.code} در صفحه عمومی ${targetUrl} مشاهده شد.`,
          message: 'کد احراز در بیوگرافی صفحه عمومی مشاهده و تأیید شد.',
          checkedAt,
        };
      }

      return {
        verified: false,
        status: 'failed',
        providerType: this.type,
        observedEvidence: `کد ${ctx.code} در محتوای عمومی ${targetUrl} یافت نشد.`,
        message: 'کد احراز هنوز در بیوگرافی کانال/صفحه دیده نشد. پس از ذخیره بیوگرافی دوباره تلاش کنید.',
        checkedAt,
      };
    } catch {
      return {
        verified: false,
        status: 'failed',
        providerType: this.type,
        observedEvidence: 'خطا در تحلیل نشانی صفحه عمومی.',
        message: 'نشانی محیط فعالیت معتبر نیست.',
        checkedAt,
      };
    }
  },
};

export const officialBotProvider: OwnershipVerificationProvider = {
  type: 'official_bot',
  async verify(_ctx) {
    const checkedAt = new Date().toISOString();
    return {
      verified: false,
      status: 'prototype',
      providerType: this.type,
      observedEvidence: 'اتصال برخط به بازو/ربات رسمی احراز مالکیت هنوز پیکربندی نشده است.',
      message:
        'درخواست احراز از طریق بازوی رسمی ثبت شد، اما به دلیل عدم اتصال برخط، وضعیت در حالت «در انتظار بررسی / پیش‌نمایش» باقی می‌ماند و تأیید خودکار صادر نمی‌شود.',
      checkedAt,
    };
  },
};

export const manualScreenshotReviewProvider: OwnershipVerificationProvider = {
  type: 'manual_screenshot_review',
  async verify(_ctx) {
    const checkedAt = new Date().toISOString();
    return {
      verified: false,
      status: 'pending_human_review',
      providerType: this.type,
      observedEvidence: 'ارجاع به صف بررسی کارشناس انسانی با اسکرین‌شات پنل مدیریت.',
      message:
        'درخواست احراز مالکیت برای بررسی اسکرین‌شات پنل مدیریت به کارشناس انسانی ارجاع شد.',
      checkedAt,
    };
  },
};

const PROVIDERS: Record<OwnershipVerificationProviderType, OwnershipVerificationProvider> = {
  website_meta_tag: websiteMetaTagProvider,
  website_file: websiteFileProvider,
  dns_txt: dnsTxtProvider,
  public_bio_code: publicBioCodeProvider,
  official_bot: officialBotProvider,
  manual_screenshot_review: manualScreenshotReviewProvider,
};

export function mapLegacyMethodToProvider(
  method: string
): OwnershipVerificationProviderType | null {
  switch (method) {
    case 'meta_tag':
    case 'website_meta_tag':
      return 'website_meta_tag';
    case 'website_file':
      return 'website_file';
    case 'dns_or_file':
    case 'dns_txt':
      return 'dns_txt';
    case 'bio_code':
    case 'public_bio_code':
      return 'public_bio_code';
    case 'bot_message':
    case 'official_bot':
      return 'official_bot';
    case 'manual_screenshot_review':
      return 'manual_screenshot_review';
    default:
      return null;
  }
}

export function getOwnershipVerificationProvider(
  providerType: OwnershipVerificationProviderType
): OwnershipVerificationProvider {
  return PROVIDERS[providerType];
}
