# OrderSawa Demo preview workflow

## Production-first boundary

OrderSawa must remain deployable as an independent production SaaS. Windows Auto Preview, its protected proxy and Cloudflare Tunnel are local Demo infrastructure, not application dependencies. Fix Demo-only failures within Demo infrastructure; never add application routes, middleware exceptions, host conditions, cache/security changes or customer UX workarounds merely to accommodate it. Classify a fault as application or infrastructure before changing it. Document pre-existing portability concerns without changing them outside the task's authorization. Normal Demo application-update authority does not authorize changing the protected manager, ACL, secrets or service definitions.

Perform routine development, builds, tests and LAN previews in the development workspace. Verify the database host, port and data directory before modifying a disposable database. Activation on the protected Demo that receives user traffic requires separate explicit owner authorization. When authorized, use the existing `ops/demo/update-demo.ps1` workflow and its gates.

Never treat a successful build or a queued request as proof that `https://rydtest.ordersawa.com` serves the new release. Require matching local Web/API release IDs, then verify the external Access-protected URL when an authorized session is available. Do not claim a 4G/mobile check without one.

Do not bypass the builder's 6 GB free-space check or delete protected releases/data/backups to satisfy it. Report insufficient space while retaining the running release. The installed protected publisher runs on Windows PowerShell 5.1; use that same runtime for an explicitly authorized manual application rollback, not PowerShell 7 (the existing release-index tree digests are runtime-sensitive).

Deliver one ZIP download per task with the manifest, report, evidence and required diffs inside. Verify its contents and SHA-256. Include the preview URL separately when relevant. Record build, local/LAN verification and protected deployment independently. For an authorized Demo activation report Task, Tests, Release, Demo Deployment and Preview URL. On failure, state the cause and the observed health of the previous release.

This authorization is Demo-only. Do not push to GitHub, deploy Production, change Cloudflare DNS/Access, run Demo migrations/seeds/resets, install Windows services, or reboot Windows without the user's separate instruction. Stop automatic activation for schema changes or failed tests. Do not stage untracked runtime data, secrets, caches, or backups. A new untracked application source file must be staged intentionally before building because the release snapshot includes Git-indexed files.

Apply the [production-first engineering policy](docs/engineering/PRODUCTION_FIRST_ENGINEERING_POLICY.md) to all OrderSawa tasks.


## OrderSawa — Permanent UI/UX Rules

### UI-001 — No unnecessary UI copy

- تجنب النصوص التوضيحية والحشو الشائع في الواجهات التي يولدها الذكاء الاصطناعي.
- لا تضف عبارات تشرح وظيفة زر أو حقل أو قسم إذا كانت وظيفته واضحة من التصميم.
- لا تضف عناوين فرعية أو أوصافاً أو تعليمات مكررة دون قيمة وظيفية حقيقية.
- اجعل الواجهة تشرح نفسها من خلال التصميم والتسلسل البصري والأيقونات والتفاعلات.
- استخدم نصوصاً عربية طبيعية ومختصرة.
- حافظ على رسائل الأخطاء والتحقق والتأكيد والتحذيرات الأمنية والرسائل الضرورية لمنع فقدان البيانات.
- إذا كان النص لا يساعد المستخدم على اتخاذ قرار أو تنفيذ إجراء أو تجنب خطأ، فلا تضفه.
- طبّق هذه القاعدة عند استخدام جميع UI/UX Skills.


### UI-002 — Mandatory Golden Reference Fidelity

عند نقل أي واجهة معتمدة من الداشبورد المستقبلي OrderSawa V62.66 إلى الكود الحقيقي:

- المرجع المعتمد إلزامي، وليس مصدر إلهام.
- يجب فحص الواجهة الأصلية فعلياً قبل التنفيذ.
- يجب نقل التصميم والتفاعلات والتسلسل البصري والسلوك الوظيفي دون اجتهادات غير معتمدة.
- تستخدم UI/UX Skills لتحسين جودة التنفيذ ودقته، وليس لإعادة تصميم الواجهة المرجعية.
- يجب إجراء مقارنة بصرية فعلية داخل Chrome باستخدام بيانات وأبعاد شاشة متكافئة.
- يجب اكتشاف الاختلافات ومعالجتها ضمن المهمة نفسها قبل التسليم.
- لا تعتبر نجاح Build أو الاختبارات البرمجية إثباتاً للمطابقة البصرية.
- لا يُعلن اكتمال المرحلة مع وجود اختلاف تصميمي غير معتمد.
- القرارات الأحدث المعتمدة من المؤسس تتقدم على المرجع في نطاقها المحدد.
- أي تعارض حقيقي بين المرجع والكود أو القرارات يستوجب عرضه على المؤسس قبل تغيير المنطق أو التصميم.


## DB-001 — Permanent Database Environment Policy

- Apply **STAGING-DATA-001** below first for all OrderSawa work involving Oracle Staging. It overrides any conflicting older instruction, including backup verification, migration, bootstrap and smoke procedures.
- Reserve Neon project `ordersawa-staging` (`spring-tree-24692070`), branch `br-damp-snow-bhy735bq`, database `ordersawa_staging_fc01_fc02` for founder previews through Oracle Staging. Reuse this database for all future application updates.
- Replacing, resetting or importing data over the preview database requires explicit founder approval.
- Codex tests use isolated local PostgreSQL databases. Creating any additional Neon project, branch or database for tests requires explicit founder approval.
- Keep necessary backups securely on the local host. Restoration of any Staging backup requires explicit founder permission, even for local verification.
- Never use Production databases for tests. Access to or changes in `OrderSawa Main` (`twilight-fog-37390593`) require separate explicit authorization.
- A development task must never stop or damage a database another task uses. Verify active dependencies before cleanup.

## STAGING-DATA-001 — Oracle Staging Database Protection

[سجل قرار المؤسس الدائم بتاريخ 17 ديسمبر 2026](docs/decisions/STAGING-DATA-001.md). تسري القاعدة على قاعدة DB-001 نفسها، وتتقدّم على أي تعليمات أقدم تتعارض معها، بما فيها أدلة النشر والرجوع والتحقق من النسخ الاحتياطية.

تُعتبر قاعدة بيانات Oracle Staging المعتمدة وبياناتها الحالية مرجعًا ثابتًا ومحميًا للاختبارات الميدانية ومراجعة المؤسس.

### 1. حماية البيانات

يُمنع Codex منعًا باتًا من إجراء أي عملية كتابة أو تغيير على قاعدة بيانات Oracle Staging دون موافقة صريحة ومحددة من المؤسس.

يشمل المنع، دون حصر:

- إنشاء مطاعم أو فروع أو حسابات تجريبية.
- إنشاء أصناف أو أقسام أو مكونات أو عناصر مكتبة.
- إنشاء طلبات أو تقييمات أو مشاهدات تجريبية.
- إضافة الصور أو تعديل مراجعها.
- تعديل أو حذف أي بيانات موجودة.
- استيراد ملفات Excel.
- تشغيل Seed Scripts.
- تنفيذ Migrations.
- استبدال قاعدة البيانات أو تغيير اتصال التطبيق بها.
- استعادة النسخ الاحتياطية أو إعادة تهيئة قاعدة البيانات.
- تنفيذ اختبارات تؤدي بصورة مباشرة أو غير مباشرة إلى تغيير البيانات.

### 2. استخدام قاعدة البيانات المعتمدة

يجب استخدام قاعدة بيانات Oracle Staging المعتمدة مسبقًا، مع الحفاظ على جميع بياناتها الحالية.

لا يجوز إنشاء قاعدة بديلة على Oracle أو استبدال المرجع المعتمد بهدف تسهيل الاختبارات.

لا يُعتبر نقص البيانات اللازمة لاختبار وظيفة معينة مبررًا لإنشاء بيانات جديدة.

### 3. بيئة الاختبارات البرمجية

جميع الاختبارات التي تتطلب إنشاء بيانات أو تعديلها أو حذفها يجب تنفيذها حصريًا على قواعد PostgreSQL محلية، معزولة، ومخصصة للاختبار، باستخدام بيانات اصطناعية.

إذا لم تتوفر بيانات مناسبة على Oracle Staging، يجب تسجيل الاختبار بالحالة:

`NOT TESTED — EXISTING DATA INSUFFICIENT`

ولا يجوز تجاوز هذا القيد بهدف إكمال الاختبارات أو تحقيق نتائج قبول أفضل.

### 4. الفصل بين صلاحية النشر وصلاحية تعديل البيانات

الموافقة على نشر إصدار جديد على Oracle Staging لا تعني الموافقة على تعديل قاعدة البيانات.

كذلك لا تمنح أي من التعليمات التالية صلاحية الكتابة على قاعدة البيانات:

- تنفيذ Smoke Tests.
- تنفيذ E2E Tests.
- التحقق من الوظائف.
- التدقيق الأمني.
- اختبار الأداء.
- التجهيز للإنتاج.
- تنفيذ مهمة هندسية شاملة.
- العمل باستقلالية.

أي استثناء يحتاج موافقة صريحة ومستقلة من المؤسس، تحدد العملية والبيانات والنطاق المسموح به.

### 5. إلزامية القاعدة

هذه قاعدة دائمة وملزمة لجميع النماذج والمحادثات والفروع ومراحل التطوير المستقبلية.

تتقدم هذه القاعدة على أي تعليمات سابقة أو عامة قد تُفسر بأنها تسمح بتعديل بيانات Oracle Staging.

عند وجود تعارض أو شك، يجب الامتناع عن تنفيذ عملية الكتابة وطلب موافقة المؤسس.

### 6. التحقق قبل التنفيذ

افحص الآثار غير المباشرة قبل التنفيذ، بما فيها الجلسات والتحليلات وسجلات الزيارات والتدقيق والمهام الخلفية والترحيلات التلقائية. إذا تعذّر إثبات خلو المسار من الكتابة، فلا تنفّذه. لا يكفي أن يكون الطلب GET أو أن تتطابق البصمات لاحقًا. استخدم للاختبارات التي تتطلب كتابة قاعدة محلية معزولة قابلة للتخلص منها.

## OrderSawa — Performance Benchmark Policy

### PERF-TEST-001

**أحجام الكتالوج**

- 50 صنفًا و100 صنف هما السيناريوهان الأساسيان للاستخدام الاعتيادي. أعطهما الأولوية في تصميم الاختبارات وتحليل النتائج.
- 200 صنف سيناريو ثانوي لكتالوج كبير ونادر نسبيًا.
- 500 صنف سيناريو استثنائي لاختبار الحد الأعلى.
- استخدم هذه الأحجام الأربعة حصريًا. يُمنع تنفيذ أو اقتراح أي اختبار أداء بكتالوج يتجاوز 500 صنف.

**محاكاة سرعة الإنترنت**

- اختبر أداء المنيو على الشبكات الضعيفة بسرعات تنزيل 50 و100 و200 و400 KB/s، بوحدة الكيلوبايت في الثانية.
- وثّق زمن تأخير الشبكة (Latency) وسرعة الرفع وإعدادات محاكاة المعالج. استخدم إعدادات الشبكة والمعالج نفسها عند مقارنة نسختين.

**مؤشرات الأداء الأساسية**

- قِس زمن ظهور المحتوى المفيد الأول، وزمن إتاحة التفاعل مع بطاقات الأصناف، وتأخير الاستجابة عند لمس بطاقة مبكرًا أثناء التحميل.
- قِس زمن فتح تفاصيل الصنف العادي، وزمن فتح Product Configuration وخياراته عند أول فتح وعند إعادة الفتح.
- قِس سرعة التنقل بين الأقسام والرجوع، وأثر التحسينات على الصفحة الرئيسية والسلة.
- استخدم قياسات p50 وp95 ومقارنات Before/After مناظرة كلما أمكن. استمرار انتظار واضح يمتد لثوانٍ عند التفاعل يعني أن انخفاضًا محدودًا في زمن التحميل لا يكفي لإعلان النجاح.

**النطاق**

- تلتزم بهذه السياسة جميع مهام اختبار وتحسين أداء المنيو، بما فيها PF2 والمراحل التالية. تظل متطلبات الاختبارات الوظيفية واختبارات صحة البيانات المستقلة عن الأداء سارية.

# OrderSawa engineering instructions

Consult `docs/decisions/DEFERRED_FEATURES.md` before transferring prototype features. Record every new owner-approved deferral there, preserve rejected versus deferred decisions, and retain existing Import/Export functionality and permissions.

For any future dashboard transfer, follow the [founder decision on V62.66 and branches](docs/decisions/V62_66_DASHBOARD_PRECEDENCE.md). No transfer is authorized by UX2.
