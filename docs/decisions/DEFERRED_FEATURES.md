# Product Owner Decisions — Deferred and Rejected Features

Decision date: 2026-11-15. These decisions apply to production application source.
Any new owner-approved deferral must be recorded here; reopening requires explicit Product Owner approval. Preserve the existing implementation unless this record specifically excludes its UI from the current transfer.

| ID | Feature / scope | Decision and context | Status | Existing behavior to preserve | Reopening |
|---|---|---|---|---|---|
| D-001 | V62 product-table availability and operational controls | Omit these columns/controls from the transferred table; no empty columns | DEFERRED — NOT IMPLEMENTED in the transferred table | Backend availability and every other existing availability surface | Owner approval |
| D-002 | Future translation UI / workflow | Do not transfer the V62 translation system | DEFERRED — NOT IMPLEMENTED | Existing supported languages | Owner approval |
| D-003 | Future Service Mode settings | Do not transfer these settings | DEFERRED — NOT IMPLEMENTED | Current Delivery/Pickup and service logic | Owner approval |
| D-004 | Future Business Catalog Import | Do not transfer this new import system under the existing import label | DEFERRED — NOT IMPLEMENTED | Existing Excel import/export, validation, roles, APIs and file format | Owner approval |
| D-005 | Future V62 sidebar / administrative structure | Keep the current Legacy role-based sidebar | DEFERRED — NOT IMPLEMENTED | Current admin/owner navigation; Categories hidden entirely from owner by latest explicit decision | Owner approval |
| D-006 | Calories, including sizes/add-ons/linked totals | Do not transfer the prototype calorie engine or fields | DEFERRED — NOT IMPLEMENTED | Existing data and pricing | Owner approval |
| D-007 | Allergens and their new library | Do not transfer this feature | DEFERRED — NOT IMPLEMENTED | Existing media/library data | Owner approval |
| D-008 | Advanced scheduling, including sizes | Do not transfer scheduling UI or engine | DEFERRED — NOT IMPLEMENTED | Current availability and operational rules | Owner approval |
| D-009 | OrderSawa Image Infrastructure — automatic AVIF/WebP media processing and universal upload pipeline | Future standalone media pipeline: accept one original/master image, generate appropriately sized responsive derivatives (AVIF where appropriate, WebP fallback), version image URLs for reliable cache invalidation, and integrate Dashboard upload states (Uploading / Processing / Ready / Failed) with Public Menu delivery. Do not expose codec/compression controls to merchants. Exact derivatives, costs, storage and rollout need a separate technical decision. This is not the current image-flash/React rendering fix. | DEFERRED — AFTER PRODUCTION 2 (DEFERRED-P2-02, previously deferred as unimplemented) | Current upload/gallery and image references, working Next.js WebP optimization and HTTP caching, correct image replacements/deletions, and current public-menu performance; no migration or conversion of existing originals now | Explicit Product Owner approval for the future image-infrastructure phase, after separate architecture/cost/performance review |
| D-010 | Product thumbnail loading schedule | Consider prioritizing all visible cards, a bounded next one or two screens, then further images according to scroll, resources and network speed. Avoid bulk loading on slow connections. | DEFERRED | Existing image delivery and retention C + progressive B | Owner approval |
| D-011 | Selective large product image preloading | C1/C2/C3 prepare one, two or three large derivatives, D prepares near interaction, E adapts to connection conditions. | DEFERRED | B keeps the ready card thumbnail during a user-initiated open | Owner approval |

## Active features — not deferred

- Existing Import: **ACTIVE — PRESERVED**. Current label: **استيراد من Excel**. Existing admin-only modal and API are retained.
- Existing Export: **ACTIVE — PRESERVED**. Current label: **تصدير**. Existing admin-only download/API and XLSX structure are retained.
- Product Configuration draft preview: **APPROVED** on 2026-11-15. Reuses customer configuration components, reads the current draft, and has no Cart/Order/Checkout/WhatsApp/auto-save actions.

## Rejected features — not merely deferred

| ID | Feature | Decision | Preserved boundary |
|---|---|---|---|
| R-001 | Standalone Meal Information Preview | REJECTED — NOT IMPLEMENTED | Do not introduce the previously rejected separate meal-information screen |
| R-002 | Extra Price/Cart Simulator | REJECTED — NOT IMPLEMENTED | The approved visual draft Configurator is not a cart or commercial simulator; final pricing remains the server's Trusted Quote |

This registry does not reopen Demo-only infrastructure decisions or supersede other saved architectural decisions.

## Approved public sidebar / feedback — 2026-11-15

- APPROVED — Public Questions navigation removed; no historical data/API deletion.
- APPROVED — Optional About us reuses restaurant description, first branch address and explicit WGS84 coordinates; no address inference.
- APPROVED — One Ratings/Complaints form. Stars required, comment required for 1–3 and optional for 4–5. No default rating.
- APPROVED — Restaurant chooses DASHBOARD (default) or WHATSAPP. Dashboard feedback permits anonymous submission and optional name/phone. Contacts are private to authorized OWNER/admin inbox access. WhatsApp only opens a prepared message, with no server send or receipt/storage claim.
- The public logo/social/language/hours behavior and all prior deferred/rejected features remain preserved. This does not transfer the future administrative sidebar.

## Approved checkout / public drawer refinement — 2026-11-16

- About now uses a validated HTTPS Google Maps share URL stored in existing dashboard settings JSON. Existing branch coordinates remain intact for other consumers; no coordinate fallback in About.
- Hours/About/Feedback are exclusive, collapsible in-drawer sections; changing sections preserves the feedback draft. AR/EN uses the existing persisted menu language.
- Anonymous Dashboard feedback: three successful submissions per visitor and restaurant in a rolling 12-hour window; 20 attempts per IP/restaurant in ten minutes. Shared PostgreSQL enforcement, no raw identifiers stored. Clearing browser storage can create a new visitor; the separate IP safety limit remains.
- WhatsApp link opening is not a sent-message receipt. Financial confirmations in acceptance tests are synthetic and isolated.

## Library, scalability and release decisions

Updated 2026-12-05 for the integrated candidate. The owner has assigned a priority only where shown. Earlier release decisions D-001–D-011 and rejected decisions above retain their identifiers.

FR1 timing update — The three DEFERRED-P2 items below or above retain their original scope, priority and approval requirements. None blocks Production 2. UX1 display fixes do not implement D-009.

| Item and status | Implemented | Remaining work, dependency and reopening condition |
|---|---|---|
| Excel Import/Export · P0 OPEN | A3/A3.1 historically supported owner-scoped and Super Admin imports. U1/U2 and the FR1 founder decision supersede that permission. Product template, preview, import and export remain Super Admin only. Legacy A–J and supported round trips remain available. | Close after the founder accepts the workflow on Staging. |
| Cloudinary → Cloudflare R2 · P0 DEFERRED — AFTER PRODUCTION 2 (DEFERRED-P2-01) | Existing delivery and uploads operate. | Migration, content validation and rollback require an approved storage project. |
| Comprehensive Security Audit · P0 DEFERRED | Regression tests cover existing roles and isolation. | Schedule the dedicated review before approving the future release for production. |
| Product Configuration Excel · DEFERRED — AFTER PRODUCTION 2 (DEFERRED-P2-03) | Ordinary imports preserve the existing network. | Await owner design for an explicit representation of the configuration tree. |
| Media/library pagination and remote picker search · DEFERRED | The product picker pages lightweight choices and retrieves selections beyond the first page. | Inventory selection retention and measure actual catalog sizes before changing each picker or paging the library. |
| Excel query batching · DEFERRED | Supported imports run transactionally. | Reopen on measured database pressure from representative imports. Data integrity and founder acceptance have separate criteria. |
| Legacy product API retirement · DEFERRED | Legacy callers retain the unlimited contract. Dashboard uses bounded pages. | Inventory all consumers and obtain a compatibility decision before retiring the legacy contract. |
| Market-scoped legacy cleanup | A2 cleanup plan is scoped and guarded in I1. Automatic backfill from restaurant data was cancelled. | Cleaning real data needs an approved target manifest, backup and restoration plan. |
| Library A5 category icons · DEFERRED | The implemented Library covers ingredient and meal-detail definitions. | Await approved category icon design. Allergens, calories and advanced translation retain D-007, D-006 and D-002 respectively. |
| Same-Origin deployment verification · DEFERRED | Local production build uses /api with browser ETag checks. | Verify proxy, conditional headers, compression and caching on the authorized deployment. |
| Branch system and C1-01 · DEFERRED by founder | Existing Legacy assignment behavior is preserved. Current restaurants do not use branches according to the founder. | Design branch identity, numbers and retry behavior when opening the real branch project. |
| Missing theme C1-04 · DEFERRED by founder | C2 verified theme creation in the restaurant transaction and retention through tested normal workflows. I1 demonstrated an SSR failure for a historical missing row. | Reopen if a supported workflow loses a theme, or a historical-data resilience task is approved. |
| C1-02 and C1-03 · IMPLEMENTED in B4/I1 | Conditional configuration capability query and narrower theme read. | Keep the existing tests. No additional transfer from C2. |

## Future performance work

Each row retains its existing priority, if any. Reopen after the stated dependency and measurement. The dashboard window consistency check in I2 is scoped to product administration.

| البند | ما يعمل حاليًا | العمل المؤجل وسبب التأجيل وشروط إعادة الفتح |
|---|---|---|
| Hybrid Navigation Architecture وNavigation State Restoration | يتولى RestaurantShell مسارات المطعم المعروفة، ويحتفظ باللقطة ويستعيد عنوان المنيو وموضعه. | تتبّع المسارات التي تضيع فيها حالة فعلية بعد الدمج. تُعالج الحالات القابلة لإعادة الاختبار داخل بند التنقل نفسه. |
| Advanced Snapshot Invalidation | إبطال تكوينات التفاصيل عند التحديث موجود. في B4 توجد إعادة تحقق مشروطة لنفس اللقطة. | يضم هذا البند Catalog Revision System وSelective Cache Invalidation. تُحدّد تبعيات السعر والتوفر والعملة والمنتجات المرتبطة وأحداث النشر قبل اختيار مفتاح الإصدار. |
| Advanced Product Configuration Cache | LRU محلي مع TTL وحد للحجم والتزامن، وTrusted Quote مستقل. | توسعة كاش التفاصيل مشروطة بقياس تفويت متكرر وبقدرة النظام على إبطال التبعيات. أي إبطال مشترك يُحال إلى البند السابق. |
| Smart Prefetch وWeak Network Resilience | تحميل عند مؤشر الفأرة أو التركيز، واحترام Save-Data و2G. مسار إعادة التحقق يتحقق من الرؤية والاتصال. | اختبر نسبة الموارد التي استُخدمت فعلًا على اتصال ضعيف وفشل الاستعادة بعد الانقطاع. يدخل التنبؤ بالقرب من البطاقة ضمن D-010/D-011 للصور. |
| First Load Optimization وProgressive Loading for Large Catalogs | SSR وتجميع قراءات التصيير موجودان. نفّذ B3 التمرير اللانهائي في داشبورد إدارة المنتجات. يظل التحميل التدريجي للمنيو العامة بندًا مستقلًا ومؤجلًا؛ يُقاس على واجهة الزائر وعلى كتالوج كبير. | ميّز تكلفة جلب الكتالوج من قاعدة البيانات عن حجم HTML وRSC وكلفة إنشاء بطاقات DOM. يُفتح العمل عند تجاوز ميزانية تُتفق عليها لكتالوج واقعي. |
| Advanced Prisma Query Optimization | يتضمن B تحسينات على استعلامات المنيو والثيم. | أعد قياس SQL للنسخة الموحدة على منيو عادي وآخر يحوي خيارات مرتبطة. تحسين استيراد Excel له بند مستقل. |
| React Rendering Optimization وMemory and CPU Optimization | توجد مكوّنات بطاقات تحفظ نتيجة التصيير وفهارس منتجات وكميات وحد لكاش التفاصيل. | اجمع React Profiler وheap profile لمسار متكرر. يُعالج المكوّن أو المرجع المحتفظ به عند إثبات مساهمته. |
| Responsive Image Optimization | موجودات محلية معلومة الأبعاد، أحجام متجاوبة وسياسة Next Image، أولوية للصور الأولى وlazy للبقية. | يُدمج في D-009 لتوليد المشتقات وD-010 لجدولة البطاقات وD-011 لتهيئة الصور الكبيرة. تبقى هجرة التخزين قرارًا مستقلًا. |
| Cache Stampede Protection وMulti-Process Cache Consistency | يوجد تجميع لطلبات تكوين متزامنة داخل العميل. كاش React يخص تصييرًا واحدًا. | إذا اعتُمد كاش مشترك أو توسع عدد العمليات، قِس الطلبات المتزامنة لنفس المطعم وحدّد المصدر المسؤول عن الإبطال. اختبر السعر بعد التعديل من عملية أخرى. |

Splitting the public snapshot payload remains deferred together with advanced invalidation. Define dependency and public loading contracts before implementation.

### PB1 — حدود التحضير المسبق والتحقق المحلي

يحضّر عرض الكارد الكبير صور الجيران المباشرين بعد اكتمال الصورة الحالية. يحترم Save-Data و2G، ويقتصر في 3G على الاتجاه التالي. يبقى التحضير على مستوى الكتالوج، وتغيير مزود الصور، والتحقق من الوكيل وCDN في بيئة منشورة ضمن البنود المؤجلة. أعادت PB1 فحص الدخول المباشر والتنقل الداخلي فوق مرجع PF1 باستخدام بيانات فرع اصطناعي. لا يغيّر هذا القياس حالة تقسيم حمولة الكتالوج أو قرار نشر Production 2.

### P2-AV1 — تكامل الداشبورد المستقبلية

حالات الطلب الثلاث والظهور المستقل نُفّذت في مسار Production 2 للمعاينة. تعتمد DB2 عقد الحفظ والمكوّن الموجودين دون إعادة تنفيذ. تبقى جدولة الفترات المتكررة والتوفر التشغيلي المستقل للفروع خارج هذا الإصدار ويجب مراجعة حدودها قبل DB4. راجع [القرار ومصفوفة التوافق](P2-AV1.md).
