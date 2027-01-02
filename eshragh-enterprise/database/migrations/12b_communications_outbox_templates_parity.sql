-- 12b_communications_outbox_templates_parity.sql
-- Idempotent PostgreSQL migration for eshragh_communications:
-- Adds notification_outbox, externalized message_templates, and Notification Center metadata columns.

CREATE TABLE IF NOT EXISTS notification_outbox (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    user_id TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    bale_chat_id TEXT NULL,
    channel TEXT NOT NULL,
    template_code TEXT NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    deduplication_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'queued',
    attempt_count INT NOT NULL DEFAULT 0,
    max_retries INT NOT NULL DEFAULT 3,
    next_attempt_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    provider_message_id TEXT NULL,
    failure_code TEXT NULL,
    sent_at_utc TIMESTAMPTZ NULL,
    delivered_at_utc TIMESTAMPTZ NULL,
    created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_outbox_due
    ON notification_outbox (status, next_attempt_at_utc);
CREATE INDEX IF NOT EXISTS idx_notification_outbox_event
    ON notification_outbox (event_type, created_at_utc DESC);

CREATE TABLE IF NOT EXISTS message_templates (
    code TEXT PRIMARY KEY,
    channel TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'fa',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    variables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    version INT NOT NULL DEFAULT 1,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE user_notifications
    ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal',
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'system',
    ADD COLUMN IF NOT EXISTS expires_at_utc TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_active
    ON user_notifications (user_phone, created_at_utc DESC)
    WHERE dismissed_at_utc IS NULL;

-- Seed externalized Persian message templates idempotently.
INSERT INTO message_templates (code, channel, language, title, body, variables_json, version, enabled)
VALUES
    ('auth.otp.sms.fa', 'sms', 'fa', 'کد ورود به اشراق', E'کد ورود شما به اشراق:{{otpCode}}\nمدت اعتبار: {{expiresInMinutes}} دقیقه\nwww.masalname.ir', '["otpCode","expiresInMinutes"]'::jsonb, 1, TRUE),
    ('auth.otp.bale.fa', 'bale', 'fa', 'کد ورود در بله', E'کد ورود شما به اشراق:{{otpCode}}\nمدت اعتبار: {{expiresInMinutes}} دقیقه\nwww.masalname.ir', '["otpCode","expiresInMinutes"]'::jsonb, 1, TRUE),
    ('bale.login.requested.fa', 'bale', 'fa', 'درخواست تأیید ورود سریع در بله', E'کد ورود شما به اشراق:{{otpCode}}\nمدت اعتبار: {{expiresInMinutes}} دقیقه\nاگر این درخواست از طرف شماست، می‌توانید همین دکمه را بزنید تا بدون واردکردن کد وارد شوید.', '["otpCode","expiresInMinutes"]'::jsonb, 1, TRUE),
    ('bale.login.approved.fa', 'bale', 'fa', 'ورود با بله تأیید شد', '{{userName}} عزیز، تأیید ورود به اشراق با موفقیت انجام شد. اگر صفحهٔ اشراق باز است، آن را باز نگه دارید تا ورود خودکار تکمیل شود.', '["userName"]'::jsonb, 1, TRUE),
    ('bale.login.rejected.fa', 'bale', 'fa', 'ورود با بله رد شد', 'ورود به اشراق ممکن نشد: {{reason}}. به صفحهٔ ورود برگردید و دوباره درخواست دهید.', '["reason"]'::jsonb, 1, TRUE),
    ('bale.magic-link.created.fa', 'bale', 'fa', 'لینک ورود یک‌بارمصرف اشراق', E'لینک یک‌بارمصرف و اختصاصی شما برای ورود بدون رمز (فقط برای ۱ بار باز کردن و تا {{expiresInSeconds}} ثانیه معتبر است — آن را برای دیگران نفرستید):\n{{actionUrl}}', '["actionUrl","expiresInSeconds"]'::jsonb, 1, TRUE),
    ('bale.magic-link.consumed.fa', 'in_app', 'fa', 'ورود امن از طریق لینک یک‌بارمصرف بله', '{{userName}} عزیز، ورود یک‌بارمصرف شما از طریق بله با موفقیت ثبت شد.', '["userName"]'::jsonb, 1, TRUE),
    ('user.registered.fa', 'in_app', 'fa', 'به سامانه اشراق خوش آمدید', '{{userName}} عزیز، ثبت‌نام شما انجام شد. برای دریافت امتیاز تکمیل پروفایل و ثبت اولین فعالیت، اطلاعات پایه را کامل کنید.', '["userName"]'::jsonb, 1, TRUE),
    ('user.profile.incomplete.fa', 'in_app', 'fa', 'تکمیل اطلاعات پروفایل کاربری', '{{userName}} عزیز، لطفاً پروفایل خود را در {{actionUrl}} تکمیل کنید تا دسترسی کامل و امتیاز تکمیل پروفایل فعال شود.', '["userName","actionUrl"]'::jsonb, 1, TRUE),
    ('user.login.completed.fa', 'in_app', 'fa', 'ورود موفق به حساب کاربری', '{{userName}} عزیز، ورود به حساب شما ثبت شد.', '["userName"]'::jsonb, 1, TRUE),
    ('user.otp.failed.fa', 'in_app', 'fa', 'تلاش ناموفق ورود با کد تأیید', 'یک تلاش ناموفق برای ورود با کد تأیید ثبت شد. اگر این اقدام از طرف شما نبوده، رمز عبور خود را بررسی کنید.', '[]'::jsonb, 1, TRUE),
    ('verification.needs-document.fa', 'bale', 'fa', 'نیاز به بارگذاری مدرک تکمیلی', 'برای تکمیل احراز فعالیت «{{activityTitle}}» نیاز به بارگذاری مدرک جدید دارید. مسیر اقدام: {{actionUrl}}', '["activityTitle","actionUrl"]'::jsonb, 1, TRUE),
    ('verification.needs-revision.fa', 'bale', 'fa', 'نیاز به اصلاح اطلاعات فعالیت', 'بخشی از اطلاعات کارت فعالیت «{{activityTitle}}» نیازمند اصلاح است. مسیر اقدام: {{actionUrl}}', '["activityTitle","actionUrl"]'::jsonb, 1, TRUE),
    ('verification.approved.fa', 'bale', 'fa', 'تأیید احراز در سامانه اشراق', 'مؤلفه یا پرونده فعالیت «{{activityTitle}}» توسط کارشناس انسانی تأیید شد. جزئیات: {{actionUrl}}', '["activityTitle","actionUrl"]'::jsonb, 1, TRUE),
    ('verification.rejected.fa', 'bale', 'fa', 'نتیجه بررسی پرونده احراز', 'بخشی از فعالیت «{{activityTitle}}» در بررسی انسانی تأیید نشد. جزئیات: {{actionUrl}}', '["activityTitle","actionUrl"]'::jsonb, 1, TRUE),
    ('points.awarded.fa', 'in_app', 'fa', 'امتیاز جدید به کارنامه شما افزوده شد', '+{{points}} امتیاز بابت «{{reason}}» در دفتر کل امتیازات شما ثبت شد.', '["points","reason"]'::jsonb, 1, TRUE),
    ('badge.awarded.fa', 'bale', 'fa', 'نشان تخصصی جدید دریافت کردید', 'تبریک! نشان «{{badgeTitle}}» به کارنامه شما در سامانه اشراق اضافه شد.', '["badgeTitle"]'::jsonb, 1, TRUE),
    ('evaluation.completed.fa', 'bale', 'fa', 'ارزیابی عملکرد شما ثبت شد', 'نتیجه ارزیابی تخصصی شما ثبت شد: امتیاز {{score}} (سطح {{grade}}).', '["score","grade"]'::jsonb, 1, TRUE),
    ('announcement.published.fa', 'bale', 'fa', '{{title}}', E'{{body}}\nمشاهده: {{actionUrl}}', '["title","body","actionUrl"]'::jsonb, 1, TRUE),
    ('ticket.created.fa', 'in_app', 'fa', 'تیکت پشتیبانی ثبت شد', 'پیام شما با کد رهگیری {{trackingCode}} ثبت شد و در صف بررسی است.', '["trackingCode"]'::jsonb, 1, TRUE),
    ('ticket.replied.fa', 'bale', 'fa', 'پاسخ جدید پشتیبانی اشراق', E'به تیکت {{trackingCode}} پاسخ داده شد: {{replySummary}}\nمشاهده: {{actionUrl}}', '["trackingCode","replySummary","actionUrl"]'::jsonb, 1, TRUE),
    ('direct.message.received.fa', 'in_app', 'fa', 'پیام مستقیم جدید', '{{senderName}}: {{messagePreview}}', '["senderName","messagePreview"]'::jsonb, 1, TRUE)
ON CONFLICT (code) DO NOTHING;
