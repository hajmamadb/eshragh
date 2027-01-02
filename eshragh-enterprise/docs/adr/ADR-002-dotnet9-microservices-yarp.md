# ADR-002: انتخاب .NET 9 Minimal API Microservices و YARP API Gateway

- **وضعیت**: پذیرفته‌شده
- **تاریخ**: ۱۴۰۵/۱۰/۱۰

## زمینه
بک‌اند فعلی (`Express + tsx`) در یک پردازش واحد قرار دارد و دامنه‌های بسیار حساس (احراز هویت و ربات بله، پرونده هوشمند ۳۰۱ مهارت، گیمیفیکیشن، پیام‌رسانی و مدیریت) را به‌هم پیوسته اجرا می‌کند.

## تصمیم
استفاده از **`.NET 9` Minimal API** برای ۸ میکروسرویس مستقل و **`YARP Reverse Proxy`** به‌عنوان API Gateway واحد با:
- قراردادهای مشترک در `Eshragh.BuildingBlocks.Contracts`
- یکتایی قالب خطا (`ApiErrorResponse` منطبق بر RFC 7807)
- استقلال چرخه عمر، استقرار و مقیاس‌پذیری هر Bounded Context

## پیامدها
- (+) امنیت نوعی بالا (Strong Typing)، عملکرد عالی، مقیاس‌پذیری مستقل سرویس‌های پرترافیک (`ProfileActivity`, `Communications`, `SmartDossier`).
- (-) نیاز به Observability (Correlation ID و OpenTelemetry) و نظم قراردادی بیشتر در فازهای ۲ تا ۴.
