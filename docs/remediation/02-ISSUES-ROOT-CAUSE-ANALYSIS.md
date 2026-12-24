# Issues and Root-Cause Analysis

**Snapshot date:** 2026-12-24  
**Source:** Production feedback admin UI and local source/test inspection  
**Privacy:** Reporter names and personal identifiers are omitted. Descriptions below are anonymized summaries of the submitted text.

The first audit covered 29 reports. Two additional reports appeared in the live panel during the follow-up, so the current register contains 31. As of the follow-up, 25 are “under review,” 4 “in progress,” and 2 “rejected/archived.” Each has an admin action note. Neither new report was reproduced in Production.

## Interpretation and limits

- All 31 report IDs are retained; related auth/evidence reports are grouped for planning, never merged or deleted.
- The admin panel status is recorded separately from technical verification. “Resolved” in the panel is not considered independently verified.
- No Production issue was reproduced during this pass. A local code/test mismatch is confirmed for password setup; it is not itself one of the 29 user reports.
- Root causes are marked **confirmed**, **candidate**, or **unknown**. A plausible code path is not a demonstrated root cause.

## Individual report analysis

| Original ID | Anonymized report description | Classification / proposed severity | Reproduction / root cause | Remediation and measurable acceptance | Owner / dependencies |
|---|---|---|---|---|---|
| `BUG-20261224-002-CC8D` | User wants to submit the text they write but cannot find a place to provide it. | UX/technical, P1 | Not reproduced; panel status is under review. Local activity flow has a textarea for describing the user's role/activity and optional PDF/DOCX/PPTX attachments. These do not prove that full text production can be submitted inline; Production/source mapping remains unknown. | Product decides inline editor versus text-file attachment. Test submit, persistence, retrieval, reviewer visibility, and size/type errors on the deployed build. | Activity owner + Product + QA. |
| `BUG-20261224-001-7BED` | Explore should require submitted work for creator status, show distributor audience, and indicate verified environments. | Product/data/UX, P1 | Not reproduced; panel status is under review. Local Explore cards show activity count, verified-environment count, and followers; a product tab discovers work from activity attachments/links. The requested role eligibility rules and authoritative audience metric are not specified. | Define role criteria and metric sources; verify counts and verification state are accurate and understandable; don't change role classification until approved. | Product + Data owner + UX. |
| `BUG-20261223-016-91E6` | Profile image does not display correctly. | Technical, P1 | Not reproduced. Candidate areas: image persistence, serialization limits, projection/fallback in profile versus Explore. | Save a test image; verify same image after reload, second session, profile, and Explore. Verify invalid/oversized image gives explicit error and safe fallback. | Frontend + Backend; test account and deployed-build mapping. |
| `BUG-20261223-015-591D` | Image zoom control is unnecessary and should be removed. | UX, P2 | Not a proven defect; it is a preference request. | Product/design chooses retain/remove/replace after keyboard, touch, and zoom accessibility review; implement only the approved behavior. | Product/design. |
| `BUG-20261223-014-4ABB` | New username does not appear to save. | Technical, P0 | Not reproduced. Confirmed code-level risk: local optimistic update precedes asynchronous sync; remote durability is not immediately established by the UI. | Verify write → API → DB → fresh-session read and uniqueness. UI must distinguish pending/synced/failed; terminal failure must be visible and retryable. | Frontend + Backend; controlled account. |
| `BUG-20261223-013-CED9` | Terms/pledge content appears duplicated or is in the wrong location. | UX/content, P1 | Product issue; local auth flow contains terms content, but Production layout was not compared to local source. | One approved source of truth and one agreed presentation location; no duplicate clause across the flow. | Product + Legal/content approval. |
| `BUG-20261223-012-2880` | If Shahkar matching fails, request manual details plus a mandatory identity-document image. | Product/privacy, P1 | No fallback failure was exercised. Root cause is not established; proposal increases sensitive-data collection. | Document fallback trigger, necessity, data minimization, access, retention, deletion/appeal policy, and error state; do not implement collection before approval. | Identity process owner + Legal + Security. |
| `BUG-20261223-011-C189` | Put an expandable introduction/pledge above registration and gate continuation on a checkbox. | UX/policy, P1 | Policy and content proposal; no usability or consent test. | Approved copy; accessible expand/collapse; explicit checked/unchecked behavior; continuation disabled until approved consent is recorded. | Product + Legal + UX. |
| `BUG-20261223-010-089A` | Remove identity-type field. | Product/policy, P1 | Unknown whether field is used for identity resolution, existing accounts, or downstream reporting. | Map every consumer and existing value first; only remove if owner approves and compatibility/migration plan passes. | Product/process owner + Backend/data. |
| `SUG-20261223-001-EB60` | Add government and service-center registration gateways. | Product/integration, P2 | No external API/contract or operational owner reviewed. | Discovery covers API access, auth, error handling, privacy, fallback, cost, and vendor ownership; only then approve implementation. | Product + Integration + Security. |
| `BUG-20261223-009-F1CC` | Remove welcome explanation. | UX, P2 | Duplicate request with 008 and 006; independent report retained. | In the approved auth copy, no redundant welcome explanation remains; essential instructions and error help remain available. | Product/design. |
| `BUG-20261223-008-3588` | Remove welcome explanation. | UX, P2 | Duplicate request with 009 and 006; independent report retained. | Same auth-copy acceptance as 009; report remains separately traceable. | Product/design. |
| `BUG-20261223-007-EA3C` | Place alternative sign-up methods in a separate box/section. | UX, P1 | Layout request; not a reproduced functional defect. | Primary sign-in remains prominent; alternative methods have clear labels, keyboard access, and responsive layout; each method still completes its flow. | UX + Frontend QA. |
| `BUG-20261223-006-EEB9` | Remove welcome title and supporting text. | UX, P2 | Duplicate request with 008/009. | Approved content audit removes redundant welcome copy without removing required instructions or consent information. | Product/design. |
| `BUG-20261223-005-1342` | Move Login/Sign-up selection to page-level tabs above the form. | UX, P1 | Structural design proposal; behavior not tested with user scenarios. | New and returning users can identify the correct flow; keyboard/screen-reader state is announced; input is preserved or reset intentionally on tab switch; mobile layout passes. | UX + Frontend QA. |
| `BUG-20261223-004-658B` | Remove selected text and the text below it. | UX/content, P2 | Targeted attachment was not reviewed; the exact text to remove is unknown. | Confirm exact target with Product; remove only approved redundant copy and regression-test adjacent guidance. | Product/design; attachment clarification. |
| `BUG-20261223-003-F776` | Reduce a blue area that competes with the Login action. | UX/accessibility, P2 | Subjective visual report; no usability test or contrast measurement performed. | Approved hierarchy keeps the primary action clear; verify contrast, focus visibility, mobile and desktop. | UX + accessibility QA. |
| `BUG-20261223-002-AC50` | Replace product logo and wordmark using supplied external asset URLs. | Brand/UX, P2 | Supplied assets were not fetched or validated. | Brand owner confirms official source and license; test aspect ratio, responsive quality, accessible name, and availability. | Brand owner + Frontend. |
| `BUG-20261223-001-D8F1` | Use a shared mobile/username and password flow instead of distinguishing Iranian and non-Iranian users. | Identity policy, P1 | Local auth code distinguishes identity paths. Whether this is inappropriate depends on product/legal rules and existing account compatibility. | Approved identity policy and recovery/legacy-account plan before changing; test all account types and avoid account lockout. | Product + Legal + Identity owner. |
| `BUG-20261215-002-48C2` | Login code was not received. | OTP/security, P0 | Report confirmed; actual delivery is unknown. UI “sent” status does not establish provider acceptance or handset delivery. | Controlled provider trace correlates request, provider status, expiry, verification, and final session. Invalid/expired/reused codes fail; rate limiting and explicit retry/error behavior pass. No OTP or full phone number in logs. | Auth + SMS provider owner; controlled test account. |
| `SUG-20261215-003-FD34` | Collect address later, when needed, rather than at sign-up. | Product/privacy, P2 | Optional-data proposal; downstream necessity and retention are unknown. | Owner defines purpose, optionality, consent, retention, access, and exact collection step; signup remains possible without address unless approved otherwise. | Product + Legal/data owner. |
| `SUG-20261215-002-0408` | Integrate fund account/IBAN and open accounts for users who lack one. | Financial product, P2 | No provider, contract, legal review, or transaction lifecycle evidence. | Separate feasibility and security review; define consent, reconciliation, failures, support, audit, and operating owner before build. | Product + Legal + Finance + Security. |
| `SUG-20261215-001-306A` | Support manual/automatic seminary-center codes. | Product/data, P2 | Authoritative reference source and update cadence unknown. | Identify source/owner; validate unknown/retired codes and audit changes; preserve existing values. | Product + Data owner. |
| `BUG-20261215-001-A9EF` | Request education documents by education level and allow multiple credentials. | Product/data/privacy, P1 | Data model and compatibility requirements not established; not a reproduced defect. | Approved credential taxonomy, multiple credential support, upload limits/access, existing-record migration plan, and reviewer UX tests. No existing records overwritten. | Product + Data + Security + Legal. |
| `BUG-20261212-006-077A` | Define evaluation criteria/weights and translate weighted scores to hours/days. | Policy/calculation, P1 | In progress in panel. Weights 25+15+30+30=100 are text-observed. Local code has distinct thresholds; correct relation to the report's scale is unknown. | Owner signs a formula sheet with input domains, nulls, rounding, examples, boundaries (40/41, 60/61, 80/81), and version policy; automated tests match signed vectors. | Evaluation policy owner + QA. |
| `BUG-20261212-005-7C71` | Activity page is long/confusing, shows prior activities, and permits easy deletion. | Data integrity/UX, P1 | In progress in panel. Local code has archive/restore behavior; deployed behavior and protections after downstream processing are unknown. | Separate create flow from history; archive/restore preserves evaluation and relations; ordinary UI cannot physically delete processed history; verify with downstream records. | Activity owner + Backend + QA. |
| `SUG-20261212-001-80B5` | Attach evidence to each claimed role/skill. | Evidence/product, P1 | In progress. Overlaps with 12-003; the separate requirement is per-claim evidence attachment. | Multiple evidence items can attach to a specific claim, each with type/source/status/reviewer/time; history and replacement are auditable; role-based visibility passes. | Process owner + Product + Backend. |
| `BUG-20261212-004-3457` | Show progress and earned badges in a simple dashboard block; remove redundant top buttons. | UX/product, P2 | In progress; no user test or dashboard interaction trace. | Progress and badges are understandable, details remain reachable, and no existing dashboard capability becomes inaccessible. | Product/design + UX QA. |
| `BUG-20261212-003-8C0B` | Selecting a verification row should reveal its related evidence and activities. | Evidence/workflow, P1 | Previously marked resolved; moved back to under review because the prior note only requested testing. Local source has evidence/detail UI; deployed row-to-evidence binding is not verified. | Independent reviewer opens each test claim and sees correctly linked activity, evidence, decision, and history; unauthorized roles are denied; verify deployed build. | Verification process owner + independent QA. |
| `BUG-20261212-002-E720` | Test report (“test issue”). | Data quality, low | Rejected/archived as test noise; no defect reproduction. | Retain record but exclude it from active defect metrics with an explicit test/noise disposition; do not delete. | Feedback admin owner. |
| `BUG-20261212-001-986C` | Location field is in the wrong place and should appear at the latest position. | UX, low | Rejected/archived; wording is ambiguous and no steps/screen are available. | Reopen only with screen, expected location, and reproduction steps; no speculative edit. | Product/design. |

## Submitted descriptions (wording preserved; identifying titles redacted)

The following retains the users' submitted description text so the investigation does not lose details through clustering. Names were present in some admin titles; those titles are intentionally omitted. URLs in the logo request are not copied because asset ownership still needs verification.

| Original ID | Submitted description |
|---|---|
| `BUG-20261224-002-CC8D` | وقتی من گفتم متن مینویسم.باید متنهامو بتونم بفرستم. جایی برای گرفتن متن نداره |
| `BUG-20261224-001-7BED` | اینجا که برای کاربر آفرینشگر زده باید الزاما تولیداتش رو بگیره و اگر تولید نفرستاد افرینشگر نیست.از طرفی اگر توزیع گر هست مشخص باشه جقدر کاربر داره.یا محیط اگر هست که قبلا بررسی و ارزیابی و احراز شده؛ باید بگه محیط احراز شده است. |
| `BUG-20261223-016-91E6` | تصویر پروفایل من رو درست نمایش نمیده |
| `BUG-20261223-015-591D` | کلید بزرگنمایی نیاز نیست، حذف شود |
| `BUG-20261223-014-4ABB` | نام کاربری جدید میزنم ذخیره نمیکنه |
| `BUG-20261223-013-CED9` | این همون معرفی اشراق و امضای عهدنامه است که باید بره بالای صفحه، از اینجا حذف بشه |
| `BUG-20261223-012-2880` | اگر تطبیق شاهکار به مشکل خورد، هم این فیلدها توسط کاربر پر شود و هم فیلد بارگزاری مدرک هویتی (تصویر یکی از مدارک هویتی مثل صفحه نخست شناسنامه یا کارت ملی حتما بارگزاری شود) |
| `BUG-20261223-011-C189` | تیتر بشود «معرفی اشراق و امضای عهدنامه» زیرش سه خط آغازین متن رو ببینه و بعد «بیشتر..» ببینه که با کلیک به صورت بازشو تا انتهای متن رو ببینه زیر این قسمت یک گزینه چک باگس با عنوان، موارد ذکر شده را مطالعه کردم و عهدنامه را امضا می‌کنم. اگر چک باکس کلیک شد (امضا شد) فیلدهای ثبت نام و کلید ادامه کار کند و الا دیسیبل باشد. |
| `BUG-20261223-010-089A` | این فیلد نیازی نیست |
| `SUG-20261223-001-EB60` | باکس ثبت نام از مسرهای دیگر زیر این باکس نیاز است ثبت نام از درگاه دولت و ثبت نام از درگاه مرکز خدمات میتونه بیاد |
| `BUG-20261223-009-F1CC` | این توضیح نیازی نیست، حذف شود |
| `BUG-20261223-008-3588` | این توضیح نیازی نیست، حذف شود |
| `BUG-20261223-007-EA3C` | مسیرهای دیگر و چها کلید زیر آن، از باکس خارج شده و باکس دومی را بسازند |
| `BUG-20261223-006-EEB9` | این تیتر خوش آمد و متن زیر آن نیز نیازی نیست |
| `BUG-20261223-005-1342` | دو گزینه ورود یا ثبت نام، از باکس خارج شوند و به عنوان تب های اصلی صفحه بالاتر از باکس قرار گیرند |
| `BUG-20261223-004-658B` | متن علامت زده شده، و متن زیرین آن حذف شوند، نیازی نیست |
| `BUG-20261223-003-F776` | این قسمت نباید رنگ آبی داشته باشد، باید ساده و با بک سفید باشد تا تمرکز مخاطب در همه صفحات سایت را به خود جلب نکند و مخاطب محل تمرکز اصلی صفحه را پیدا کند، در این صفحه مخاطب باید روی دکمه ورود تمرکز داشته باشد نه جای دیگر |
| `BUG-20261223-002-AC50` | لوگو اشراق را جایگزین کنید. (دو آدرس فایل لوگو و تایپ عنوان در متن اصلی گزارش آمده‌اند؛ آن‌ها در این سند حذف شده‌اند تا منبع و مجوزشان پیش از استفاده بررسی شود.) |
| `BUG-20261223-001-D8F1` | در بخش ورود نیازی به تفکیک بین ایرانی و اتباع نیست هر دو با نام کاربری (موبایل) و رمز عبور وارد سیستم می شوند |
| `BUG-20261215-002-48C2` | نتوانستم کد رو دریافت کنم |
| `SUG-20261215-003-FD34` | با توجه به نیاز به آدرس در موارد متعدد مثل افتتاح حساب و.‌‌.. و همچنین ایجاد سفیران جغرافیایی لازم هست این مورد هم در سامانه درج شود. هر چند نیاز نیست از همان ابتدا گرفته شود اما به صورت پاد آپ در ادامه مسیر هم میشه این اطلاعات را گرفت و تکمیل کرد |
| `SUG-20261215-002-0408` | با توجه به حمایت و پرداخت نیاز هست با صندوق اتصال داشته باشیم تا شماره حساب هم سیستمی داخل سامانه بنشینه و همچنین برای کسانی که شماره حساب ندارند به صورت فوری افتتاح حساب شود |
| `SUG-20261215-001-306A` | اگر حوزوی بود کد های مراکز مربوطه اتوماتیک یا دستی وارد شود عموما مورد نیاز هست |
| `BUG-20261215-001-A9EF` | باید مدارک را مطابق انتخاب سطح تحصیلی بخواهیم همچنین اگر بعدا تخصص های مختلف مورد نیاز مان هست که هست باید بتواند چند مورد را وارد کند مثلاً یک حوزوی یک دانشگاهی یک مؤسسه تخصصی و... |
| `BUG-20261212-006-077A` | برای ارزیابی چند چیز مهم است. در هر نقش البته ملاکهای خود را دارد که در نهایت بر اساس امتیاز 100 محاسبه میشود از امتیاز 0 تا 40 ضعیف 41 تا60 متوسط 61 تا 80 خوب 81 تا 100 عالی حالا هر ردیف برای ارزیابی هم تعداد باید فیلد داشته باشه که نوشته بشه؛ و هم هم بر اساس محاسبات امین( نام نوعی مخاسبه ارزش گزارش است) حاصل ضرب چند عدد تبدیل به ساعت و روز میشود پس پارامترهای ارزیابی و وزنشون مهمه 1. پیام و محتوا با سقف نمره 25 2. اقتضائات مدیوم با سقف نمره 15 3.کیفی و مهارتی با سقف نمره 30 4. امتیاز اثر گذاری و قدرت انتقال پیام با سقف نمره 30 لحاظ میشود. فعلا در همه نقشها و گرایشها اینها رو داریم. |
| `BUG-20261212-005-7C71` | وقتی فعالیت جدید قراره تعریف کنه؛ نباید فعالیت های قبلی اینجوری بیاد و راحت بشه حذف کرد, خصوصا اگر عملیاتی روش صورت گرفته نباید قابلیت حذف وجوددداشته باشه به هر حال طولانی شدن صحه کاربر روگیج و گنگ و گم میکنه |
| `SUG-20261212-001-80B5` | همون مستندات رو باید بتونه بگیره ک بشینه سر جای خودش.در واقع اگر ادعایی شده که احراز نشده همینجا باید مستندات تا هر میزانی که کاربر نیاز داره بزنه و ثابت کنه. |
| `BUG-20261212-004-3457` | فقط داشبورد داریم یکی از بلوک های داشبورد باید گیمیفیکیشن مسیر پیشرفت کاربر در سامانه اشراق باشد، خیلی ساده و قابل فهم. و پس از کسب اولین نشان ها در همین بلوک باید لیست نشان های اخذ شده اش را نیز ببیند. پس دو کلید بالایی داشبورد / گیمیفیکیشن نیاز نیست. |
| `BUG-20261212-003-8C0B` | هر گزینه احتمالی که ذیل پرونده افراد پیشنهاد می گردد باید به مستندات و فعالیت مرتبط وصل باشد که کارشناس یا هر عامل احراز کننده ای بتواند با بررسی و انطباق آن احراز یا عدم احراز را کشف نماید. پس با کلیک روی هر ردیف باید آن مستندات و فعالیت های مرتبط را ببیند. |
| `BUG-20261212-002-E720` | تست اشکال یابی |
| `BUG-20261212-001-986C` | این جاش اینجا نیست باید بره آخرین موقعیت |

## Root-cause analysis of confirmed code-level defects

### Password configuration state (fixed locally)

1. **Confirmed root cause:** `hasConfiguredPassword` returned true on `passwordSet: true` without checking for a corresponding stored credential.
2. **Layer:** Auth/profile state interpretation.
3. **Control gap:** A persisted boolean is trusted without checking the credential material required by the login path; the test catches the inconsistent state.
4. **Scope:** Confirmed local correctness defect in account setup state. No bypass or Production impact is asserted.
5. **Change and verification:** Removed the profile-flag shortcut. The existing test covering a stale flag and missing credential passes; successful/failed login cases in that test pass. TypeScript check passes.

### Feedback/database admin route and metric (high-risk findings from code audit)

1. **Observed:** No obvious authorization guard appears in the feedback router; dashboard fallback count differs from API count, and error handling can hide fetch failure.
2. **Layer:** API authorization and admin data presentation.
3. **Control gap:** Route-level policy is not explicit at the router boundary; UI fallback/error semantics do not distinguish authoritative data from a placeholder.
4. **Scope:** Potential security exposure and observability defect. Actual deployed reachability is unverified.
5. **Regression prevention:** Authenticated/unauthenticated role matrix tests; integration tests proving admin-only list/detail/mutations; API failure test asserting visible error and no success-shaped fallback.

## Shared design packages while preserving individual IDs

- **Auth content/layout:** 004–009, 011, 013. Resolve through one approved flow/copy package, but retain each row's own acceptance and status.
- **Auth identity/fallback:** 001, 010, 012. Requires policy/legal sign-off and legacy-account analysis before code changes.
- **Evidence-to-claim:** `BUG-20261212-003-8C0B` and `SUG-20261212-001-80B5`. Related, but one is reviewer navigation; the other is user evidence submission.
- **Activity history:** `BUG-20261212-005-7C71`. Archive, history, audit log, and user-facing page length are related but not interchangeable.

## Items requiring external evidence or decisions

- Provider delivery trace and controlled test for OTP.
- Build/source mapping for Production version `mb_000.12.67`, build ID `my1dsay8`.
- Product/Legal decisions for identity fields, consent text, mandatory ID documents, address, evidence retention, and financial integrations.
- Product definition of eligible creator submissions, the distributor audience metric, and verified-environment display.
- Product decision whether a text work is entered inline or supplied as a text-file attachment.
- Independent Production verification for the panel's resolved evidence report.
- Authoritative formula and examples for evaluation-to-time conversion.
