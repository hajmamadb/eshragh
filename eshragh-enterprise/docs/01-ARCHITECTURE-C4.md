# ۱. معماری سیستم بر اساس مدل C4 (`Architecture C4`)

این سند معماری هدف سامانه سازمانی اشراق را در سه سطح مدل C4 نمایش می‌دهد.

---

## سطح ۱: کانتکست سیستم (`System Context`)

```mermaid
flowchart TB
    User["کنشگر / کاربر عادی (وب و موبایل)"]
    Specialist["کارشناس احراز و ارزیابی انسانی"]
    Admin["مدیر سامانه و تنظیمات"]

    Eshragh["سامانه اشراق (Next.js 15 + .NET 9 Microservices)"]

    TSMS["سرویس پیامک (TSMS)"]
    Bale["API رسمی ربات بله (tapi.bale.ai)"]
    Shahkar["سرویس تطبیق هویت (شاهکار)"]
    AI["سرویس‌های هوش مصنوعی (پیش‌بررسی و استخراج)"]

    User -->|"ثبت فعالیت، مشاهده کارت، امتیاز، خدمات، اطلاعیه‌ها"| Eshragh
    Specialist -->|"بررسی صف ۲۸ مؤلفه، تأیید/رد/درخواست مدرک، ارزیابی چهارشاخصه"| Eshragh
    Admin -->|"مدیریت کاربران، کاتالوگ ۳۰۱، سیاست‌ها، اطلاعیه‌ها"| Eshragh

    Eshragh -->|"ارسال OTP چهاررقمی و اعلان"| TSMS
    Eshragh -->|"ارسال اطلاعیه با دکمه شیشه‌ای امن و وب‌هوک"| Bale
    Eshragh -->|"استعلام تطبیق کدملی و شماره همراه"| Shahkar
    Eshragh -->|"پیش‌بررسی متن و پیوست‌های ماسک‌شده (بدون PII)"| AI
```

---

## سطح ۲: کانتینرها (`Container Diagram`)

```mermaid
flowchart LR
    Client["مرورگر / PWA کاربر (RTL Mobile & Desktop)"]

    subgraph Frontend["لایه فرانت‌اند (Next.js 15)"]
        Web["apps/web — Next.js 15 App Router (BFF + SSR/CSR + Mock/Gateway Adapter)"]
    end

    subgraph Edge["لایه درگاه (API Gateway)"]
        GW["Eshragh.ApiGateway (YARP Reverse Proxy — پورت 5000)"]
    end

    subgraph Services["۸ میکروسرویس مستقل (.NET 9 Minimal API)"]
        S1["Identity.Service (:5101)"]
        S2["ProfileActivity.Service (:5102)"]
        S3["SmartDossier.Service (:5103)"]
        S4["Evaluation.Service (:5104)"]
        S5["Gamification.Service (:5105)"]
        S6["Communications.Service (:5106)"]
        S7["HubServices.Service (:5107)"]
        S8["AdminOps.Service (:5108)"]
    end

    subgraph Phase3["زیرساخت فاز ۳ (فعلاً In-Memory)"]
        MQ["Message Broker (RabbitMQ + MassTransit)"]
        DB["Database-per-Service (PostgreSQL + Redis)"]
    end

    Client --> Web
    Web -->|"REST/JSON + HttpOnly Cookies"| GW
    GW -->|"/api/v1/identity/*"| S1
    GW -->|"/api/v1/activities/*"| S2
    GW -->|"/api/v1/dossiers/*"| S3
    GW -->|"/api/v1/evaluations/*"| S4
    GW -->|"/api/v1/gamification/*"| S5
    GW -->|"/api/v1/communications/*"| S6
    GW -->|"/api/v1/hub-services/*"| S7
    GW -->|"/api/v1/admin/*"| S8

    S1 -.-> MQ
    S2 -.-> MQ
    S3 -.-> MQ
    S4 -.-> MQ
    S5 -.-> MQ
    S6 -.-> MQ
    S7 -.-> MQ
    S8 -.-> MQ

    Services -.-> DB
```

---

## سطح ۳: کامپوننت‌های کلیدی (`SmartDossier.Service` و `Identity.Service`)

```mermaid
flowchart TD
    subgraph SmartDossier["Eshragh.SmartDossier.Service"]
        SD_API["Minimal API Endpoints (/api/v1/dossiers/*)"]
        SD_Pre["Pre-Review Policy & 301-Catalog Guard"]
        SD_Human["Human-Only Decision Validator (Blocks AI final approval)"]
        SD_Repo["IDossierRepository (Phase 1: In-Memory / Phase 3: EF Core)"]
    end

    subgraph Identity["Eshragh.Identity.Service"]
        ID_API["Minimal API Endpoints (/api/v1/identity/*)"]
        ID_Otp["4-Digit OTP Manager (Rate Limit + TTL)"]
        ID_Bale["Bale Callback Intent & 60s Single-Use Link Minter"]
        ID_Repo["IIdentityRepository (Phase 1: In-Memory / Phase 3: EF Core)"]
    end

    SD_API --> SD_Pre
    SD_API --> SD_Human
    SD_Pre --> SD_Repo
    SD_Human --> SD_Repo

    ID_API --> ID_Otp
    ID_API --> ID_Bale
    ID_Otp --> ID_Repo
    ID_Bale --> ID_Repo
```

---

## دغدغه‌های متقاطع (`Cross-Cutting Concerns`)

| دغدغه | پیاده‌سازی در فاز ۱ | ارتقا در فاز ۲–۴ |
| :--- | :--- | :--- |
| **Correlation ID** | تزریق و بازگردانی هدر `X-Correlation-Id` در `Eshragh.ApiGateway` | انتشار در OpenTelemetry Trace و Logهای ساختاریافته |
| **مدیریت خطا** | قرارداد استاندارد `ApiErrorResponse` (RFC 7807 + `code`, `messageFa`, `traceId`) | Middleware مرکزی Exception Handling در همه سرویس‌ها |
| **Health Checks** | مسیر `/health/live` و `/health/ready` روی گیت‌وی و همه ۸ میکروسرویس | اتصال به Kubernetes Liveness/Readiness Probes |
| **امنیت نشست** | کوکی `HttpOnly; SameSite=Lax; Secure` + توکن ۶۰ ثانیه‌ای یک‌بارمصرف بله | Data Protection Key Ring مشترک + چرخش کلید JWT/Session |
| **سیاست نرخ درخواست** | تعریف آستانه‌های Rate Limit در اسناد API و گیت‌وی | YARP + ASP.NET Core Rate Limiter مبتنی بر Redis |
