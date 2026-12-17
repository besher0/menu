# OrderSawa engineering instructions

Apply the [production-first engineering policy](docs/engineering/PRODUCTION_FIRST_ENGINEERING_POLICY.md) to all OrderSawa tasks.

Consult `docs/decisions/DEFERRED_FEATURES.md` before transferring prototype features. Record every new owner-approved deferral there, preserve rejected versus deferred decisions, and retain existing Import/Export functionality and permissions.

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

For any future dashboard transfer, follow the [founder decision on V62.66 and branches](docs/decisions/V62_66_DASHBOARD_PRECEDENCE.md). No transfer is authorized by UX2.
