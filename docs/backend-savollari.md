# Backend dasturchiga savollar va so'rovlar

Sana: 2026-12-15. Manba: frontend kodi (Young Adults CRM) audit qilindi, Swagger rasmlari bilan solishtirildi.

Frontend quyidagi joylarda backend qanday ishlashini **bilmaydi va taxmin qiladi**. Har savolda: endpoint, nima so'raladi, frontend hozir nima qiladi va javob noto'g'ri bo'lsa nima bo'ladi. "Rasm" qatorida savolni hal qiladigan Swagger ko'rinishi yozilgan (Parameters, Request body va Responses bilan).

---

## 1. Eng xavfli 15 ta savol

### 1. Muzlatishda balansni qayta hisoblash
- **Swagger'dan aniq (2026-12-15):** `POST /student-groups/{id}/freeze` multipart: `startDate` (majburiy), `endDate`, `reason`, **`recalculate`** (boolean: `true` bo'lsa muzlatilgan kunlar uchun qarz hisoblanmaydi, `false` bo'lsa muzlatilgan kunlar uchun ham qarz yoziladi). Maydon nomi `recalculate`, frontend esa shu paytgacha `recalculateBalance` yuborgan (tuzatildi, quyidagi savollar qoldi).
- **Savol:** `recalculate` yuborilmasa, standart qiymat nima (`true` yoki `false`)? Multipart orqali `recalculate=false` qanday o'qiladi (satr "false" noto'g'ri `true` bo'lib ketmaydimi)? Frontend `false` ni yubormaydi (Boolean("false") === true xavfi), shuning uchun "qayta hisoblamaslik" tanlovi hozir backendning standartiga tayanadi.
- **`PATCH /student-groups/{id}/status`** (Swagger'dan aniq): multipart `status` (majburiy), `reason`, `reasonId`, `isAllGroup`, `studentDelete`. `recalculate` yo'q. Guruhdan chiqarish oynasidagi "Recalculate" katakchasi hech nimaga ulanmagan: backend chiqishda qarzni o'zi hisoblaydimi (`finalDebt` shu uchunmi)? Kerak bo'lsa, status endpointiga ham `recalculate` qo'shish mumkinmi?
- **Rasm:** kerak emas; yozma javob kerak.

### 2. Qarzni yopish va pulni qaytarish
- **Endpoint:** `POST /students/{id}/write-off` (kodda "taklif qilingan, tasdiqlanmagan"), `POST /finance/withdrawals`.
- **Swagger'dan aniq (2026-12-15):** `POST /finance/withdrawals` (multipart) tavsifi: "Ta'sischilar yoki rahbarlar tomonidan kassadan olingan mablag'ni qayd etadi" (Withdrawal / Dividend). Maydonlar: `recipientName`*, `amount`*, `paymentMethodId`*, `branchId`*, `date`, `reason`. **`studentId` yo'q**, ya'ni bu endpoint o'quvchiga pul qaytarish uchun emas, rahbar/ta'sischi kassadan pul olishi uchun.
- **Savol:** o'quvchiga pulni qaytarish (refund) uchun to'g'ri endpoint qaysi? Mavjud to'lovni `DELETE /finance/payments/{id}` (REFUNDED) bilan qaytarish shu maqsadmi? Qisman qaytarish mumkinmi? `POST /students/{id}/write-off` bormi (Swagger'da topilmadi)? Yo'q bo'lsa, o'quvchi qarzini yopish qaysi endpoint orqali (summa, sabab, guruh)? U balansni o'zgartiradimi va daftarga yozadimi?
- **Frontend hozir (2026-10-19 dan):** "Pulni qaytarish" shu `withdrawals` endpointiga o'quvchi ismini `recipientName` qilib, sababni `Return money (student <id>): <izoh>` ko'rinishida yozadi. Natija: qaytarish **rahbarlar kassadan olgan pul (dividend) ro'yxatiga** tushadi va o'quvchi balansi kamaymaydi. Write-off har safar xato oladi (ehtimol 404; hali jonli javobi ko'rilmagan).
- **Finance bo'limi endpointlari (Swagger ro'yxati, 2026-12-15):** o'quvchiga pul qaytarish yoki qarzni kechirish uchun alohida endpoint **yo'q**. Yaqinlari: `DELETE /finance/payments/{id}` ("To'lovni bekor qilish (Refund / Soft delete)", to'lov REFUNDED bo'ladi), `PATCH /finance/payments/{id}` ("To'lovni tahrirlash"), `PATCH /finance/debt/{studentId}/{groupId}` ("Talaba qarzini / guruh narxini tahrirlash").
- **Savol:** (a) `DELETE /finance/payments/{id}` o'quvchi balansini to'lov summasiga kamaytiradimi va kassa chiqimi sifatida hisoblanadimi? (b) Qisman qaytarish uchun `PATCH /finance/payments/{id}` da summani kamaytirsa bo'ladimi, balans mos o'zgaradimi? (c) To'lovga bog'lanmagan qaytarish (ortiqcha to'lov, oldindan to'lov) va qarzni kechirish uchun endpoint qo'shasizmi?
- **Taklif (backend uchun):** `POST /finance/refunds`: `studentId`*, `amount`*, `paymentMethodId`*, `branchId`*, `groupId`, `paymentId`, `date`, `reason`. Natija: o'quvchi balansi `amount` ga kamayadi, kassadan chiqim yoziladi, rahbarlar pul yechishi (`withdrawals`) ro'yxatiga **tushmaydi**; `GET /finance/refunds` va `/total` bo'ladi. `POST /finance/write-offs` (yoki `POST /students/{id}/write-off`): `studentId`*, `amount`*, `reason`*, `groupId`, `date`. Natija: qarz `amount` ga kamayadi, kassada pul harakati yo'q, audit logga yoziladi.
- **Rasm:** Students teg ostidagi endpointlar ro'yxati (write-off bormi ko'rish uchun); `PATCH /finance/payments/{id}` Request body va `DELETE /finance/payments/{id}` tavsifi.

### 3. Qarzdorlar qatori: qarz qaysi maydonda?
- **Endpoint:** `GET /finance/debtors` (+ `/finance/debtors/total`).
- **Swagger'dan aniq (2026-12-15):** `GET /finance/debtors/total` javobi `{"success":true,"data":{"total":<son>}}`: kalit `total`. Parametrlari `GET /finance/debtors` bilan bir xil (page, limit, branchId, startDate, endDate, search, categoryId, paymentMethodId, includeInactive).
- **Savol (qolgan):** hozir qolgan qarz qaysi maydon: `balance`, `debtAmount`, `debt` yoki `amount`? Ishora qanday (manfiy balans = qarz)? `amount` oyning hisobimi? Bir o'quvchi ikki guruhda bo'lsa, ikki qator keladimi (`id = studentId_groupId`)? Qatorda o'quvchining holati (faol/arxiv) bormi?
- **Frontend hozir:** `balance ?? debtAmount ?? debt ?? amount` tartibida o'qiydi. Kodda "Sentabrda jonli tasdiqlangan" deb `groups[{id,name,courseName,status}]` massivi yozilgan, lekin yangi namunada yagona `group` bor: javob o'zgargan.
- **Rasm:** `GET /finance/debtors` 200 javobi (ochilgan holatda). `/total` ko'rilgan.

### 4. `includeInactive` parametri
- **Endpoint:** `GET /finance/payments`, `GET /finance/debtors`.
- **Swagger'dan aniq (2026-12-15):** parametr `GET /finance/debtors/total` da bor: "Chiqib ketgan (faol bo'lmagan) talabalarni ham qo'shish"; turi Swagger'da `object` deb ko'rinadi, namuna qiymati `{}`.
- **Savol:** parametr `GET /finance/payments` va `GET /finance/debtors` ning o'zida ham bormi? Standart qiymati nima? Standart holatda arxivlangan (chiqib ketgan) o'quvchilarning to'lovlari/qarzlari yashirinadimi? `meta.total` ularni sanaydimi? `/finance/payments/excel` ham uni qabul qiladimi? To'g'ri qiymat formati `true`mi (Swagger "object" deb ko'rsatadi)?
- **Frontend hozir:** 2026-12-15 dan All payments `includeInactive=true` yuboradi (rad etilsa, usiz qayta so'raydi). Qarzdorlar yubormaydi. Excel yubormaydi.
- **Rasm:** ikkala endpointning Parameters bloki.

### 5. 429 ("3 tadan ortiq parallel")
- **Savol:** cheklov marshrut bo'yichami yoki metod+marshrut bo'yichami? Foydalanuvchi, IP yoki token bo'yichami? 429 qaytganda handler **ishlamagan** bo'ladimi (ya'ni `POST /finance/payments` qo'llanib, keyin 429 qaytishi mumkin emasmi)?
- **Frontend hozir:** 429 da yozish so'rovlarini ham 4 martagacha qayta yuboradi ("handler ishlamagan" deb taxmin qiladi). Aksi bo'lsa, to'lov yoki a'zolik ikki marta yoziladi. Parallel o'qish: har endpointga 3 tadan, jami 6 ta.
- **Rasm yo'q:** yozma javob kerak.

### 6. Token yangilash
- **Endpoint:** `POST /auth/refresh`, `POST /auth/login`.
- **Swagger'dan aniq (2026-12-15):** `POST /auth/refresh` multipart: `refreshToken`* . Tavsif: "yaroqlilik muddati tugamagan refresh token orqali **yangi access va refresh tokenlarni** oladi", javob kodi 201. Ya'ni har yangilashda yangi refresh token ham beriladi (almashish/rotatsiya). Frontend yangi refresh tokenni saqlaydi.
- **Savol (qolgan):** eski refresh token yangilangandan keyin darhol bekor bo'ladimi? Javobda kalitlar aynan qanday (`token`/`accessToken`/`refreshToken`)? Access va refresh muddati? Kun almashganda majburiy chiqish serverdami yoki faqat frontendda?
- **Frontend hozir:** `data.token ?? data.accessToken` va `data.refreshToken` ni o'qiydi.
- **Rasm:** `POST /auth/refresh` va `/auth/login` 200/201 javob tanasi (tokenlarni yopib yuboring).

### 7. Eng katta `limit`
- **Endpointlar:** `/students`, `/student-groups`, `/groups`, `/rooms`, `/finance/payments`, `/finance/debtors`, Excel endpointlari.
- **Savol:** har birining eng katta `limit` qiymati? Undan oshsa 400 qaytadimi yoki jim qisqartirib to'g'ri `meta.totalPages` qaytadimi?
- **Frontend hozir:** Students 3000/1000, to'lovlar va qarzdorlar 1000 (400 bo'lsa 100), Excel 3000 va 1 000 000, xonalar 500. Jim qisqartirilsa, faqat `meta.totalPages` da bilinadi.
- **Rasm:** shu endpointlarda `limit` parametr tavsifi.

### 8. `GET /student-groups` filtrlari
- **Savol:** nega `groupId` bilan `status=INACTIVE/DELETED` birga hech narsa qaytarmaydi (jonli tasdiqlangan)? `status` bir nechta qiymat oladimi? `status` yuborilmasa INACTIVE/DELETED chiqarib tashlanishi atayinmi?
- **Frontend hozir:** butun filial bo'yicha 500–1000 qator yuklab, brauzerda filtrlaydi (katta filialda qisqarishi mumkin).
- **Rasm:** Parameters bloki va to'liq javob namunasi.

### 9. Arxiv sahifasi
- **Endpoint:** `GET /archives`, `PATCH /students|teachers|users/{id}/toggle-status`, DELETE'lar.
- **Swagger'dan aniq (2026-12-15), STUDENT qatori:** `id`, `name`, `phone`, `role`, `branch` (filial nomi, matn), `balance`, `leaveReason`, `leaveReasonId`, `leaveNote`, `reason`, `reasonId`, `archivedBy`, `archivedAt`, `deletedBy`, `deletedByName`, `deletedById`, `deletedAt`. Parametrlar: `search`, `status` (ACTIVE/INACTIVE), `page`, `limit`, `branchId`, `role` (ADMIN, TEACHER, STUDENT), `reasonId`, `startDate`, `endDate`. Kuzatilgan qatorda `archivedBy` va `deletedByName` `null`, faqat `deletedById` to'ldirilgan; `leaveNote` va `reason` bir xil matn, `leaveReason` `null`.
- **Savol (qolgan):** qatordagi `id` o'quvchining o'z id simi (`PATCH /students/{id}/toggle-status` va DELETE shu id ni oladimi)? `deletedById` aynan arxivlagan xodimmi (nega `archivedBy` va `deletedByName` bo'sh)? `leaveReason` qo'yilganda matn yoki obyektmi? O'qituvchi va xodim qatorlari qanday ko'rinishda (qaysi id)?
- **Frontend hozir:** sabab nomini `leaveReason` dan, izohni `leaveNote` dan oladi; xodim ismini `deletedById` bo'yicha filial xodimlari ro'yxatidan topadi. `id` ni qaytarish va o'chirishda ishlatadi (boshqa id yo'q).
- **Rasm:** O'qituvchi (`role=TEACHER`) va xodim (`role=ADMIN`) qatorining 200 javobi; `leaveReason` to'ldirilgan qator.

### 10. O'quvchi to'lov tarixi
- **Endpoint:** `GET /students/{id}/finance-history`.
- **Swagger'dan aniq (2026-12-15):** javob oyma-oy ro'yxat: `month` ("2026-12"), `debts[]`, `payments[]`, `totalDebt`, `totalPaid`, `monthBalance`, `runningBalance`. `debts[]` yozuvi: `type` ("DEBT"), `amount` (qolgan summa), `originalAmount` (to'liq narx), `groupId`, `groupName`, `branchId`, `branchName`, `isCurrentBranch`, `description`, `discount`, `date`, `author`. Qarz yozuvida `id` yo'q. Kuzatilgan o'quvchida `payments[]` bo'sh edi.
- **Savol:** `payments[]` yozuvida qanday maydonlar bor? Unga `id`, `groupId`, `paymentMethodId` qo'shsa bo'ladimi? Qarz yozuviga ham `id` bering (qarzni tahrirlash uchun)?
- **Frontend hozir:** to'lovlarni "bir xil kun + summa (±1) + usul nomi" bo'yicha topadi. Tahrir, qaytarish, o'chirish va chek noto'g'ri to'lovga tegishi mumkin.
- **Rasm:** to'lovi bor o'quvchining `finance-history` 200 namunasi (`payments[]` to'ldirilgan).

### 11. Guruhni o'tkazish va qo'shish
- **Endpoint:** `POST /groups/{id}/students/transfer`, `POST /groups/{id}/students/assign`.
- **Swagger'dan aniq (2026-12-15):** `POST /groups/{id}/students/transfer` JSON: `studentId`, `newGroupId`, `reason`, `paymentEndDate`, `paymentStartDate`, `keepCustomPrice`. **`status` maydoni yo'q.** Javob kodi 201, tana ko'rsatilmagan. Frontend shu maydonlarning hammasini bilar edi (`keepCustomPrice` ni yubormaydi).
- **Savol:** `paymentStartDate` yuborilmasa, yangi a'zolik qaysi holatda yaratiladi (ACTIVE va bugundan hisob, yoki PROBATION)? 201 javobida yangi a'zolik id si bormi? Yangi a'zolikni bitta so'rovda PROBATION qilib yaratishning yo'li bormi? `PATCH .../status` bilan PROBATION ga o'tkazilganda `paymentStartDate` tozalanadimi? `assign` dagi `date` nimani anglatadi?
- **Frontend hozir:** o'tkazishdan keyin ikkinchi so'rov bilan PROBATION qiladi; u yiqilsa, yangi guruhda to'lov hisobi boshlanadi. Maxsus narxni `GET /student-groups?limit=1` ning birinchi qatoriga yozadi (eski qatorga tushishi mumkin).
- **`POST /groups/{id}/students/assign` (Swagger'dan aniq, 2026-12-15):** JSON `studentIds[]`, `paymentStartDate`, `joinedAt`, `date`, `status` (namunada `PROBATION`). Javob 201, tana yo'q. Frontend `status`, `joinedAt`, `paymentStartDate` ni yuboradi, `date` ni yubormaydi.
- **Savol (assign):** `date` nimani anglatadi va `joinedAt` bilan farqi nima? Yangi a'zolik id larini qaytarasizmi?
- **Rasm:** kerak emas (`transfer` va `assign` ning request body lari ko'rilgan; javob tanasi yo'q).

### 12. `GET /student-groups` qatori
- **Namunada ko'rindi** (faol a'zolik, shuning uchun qiymatlari `null`): qatorda `exitType`, `customPrice`, `finalDebt`, `discountReason`, `leaveReasonId`, `leaveNote`, `updatedById`, `exitedAt`, ichma-ich `student` va `group` bor. `GET /archives` ham xuddi shu `leaveReasonId`/`leaveNote` nomlarini ishlatadi.
- **Frontend avval boshqa nomlarni o'qigan** (`reason`, `reasonId`, `comment`, `processedBy`), shu sababli Settings → Student left sahifasidagi sabab, izoh va xodim ustunlari "—" ko'rsatgan bo'lishi mumkin. Endi `leaveReasonId`, `leaveNote`, `updatedById` o'qiladi (xodim ismi `updatedById` bo'yicha xodimlar ro'yxatidan topiladi). Ketgan a'zolikning haqiqiy qiymatlari hali ko'rilmagan.
- **Savol:** `leaveReasonId` sabablar ro'yxatidagi id mi? `leaveNote` xodim yozgan izohmi? `exitType` qanday qiymatlar oladi (masalan: o'zi ketdi, haydaldi, guruh yopildi)? `updatedById` oxirgi o'zgartirgan xodim id sini bildiradimi (nomini qayerdan olamiz)? Chiqishdan oldingi holat (sinov/muzlatilgan/faol) saqlanadimi (`previousStatus`)?
- **Frontend hozir:** chiqishdan oldingi holatni to'lov boshlanish sanasi va muzlatishlar ro'yxatidan taxminan hisoblaydi.
- **Rasm:** `exitType` enum qiymatlari (Swagger sxemasi) va ketgan a'zolikning to'liq javobi.

### 13. Portallar
- **Endpointlar:** 7 ta `/teacher-portal/*`, 6 ta `/student-portal/*` (balance, dashboard, groups, payments, profile, schedule).
- **Savol:** javob shakllari. Ro'yxatdagi o'quvchi `id` si o'quvchi id simi (a'zolik id si emas)? O'qituvchi ro'yxati qarzdorlik belgisini beradimi?
- **Frontend hozir:** hammasi tavsif matnidan taxmin qilingan; to'g'ri maydon topilmasa 0 yoki bo'sh ko'rsatadi.
- **Rasm:** har endpoint uchun "Try it out" 200 javobi.

### 14. Hisobotlar va davomat
- **Endpointlar:** `GET /reports/*`, `GET /attendances/report`, `GET /students/{id}/attendance-report`, `GET /attendances/group/{id}`.
- **Savol:** javob ro'yxatmi, jamlanmami yoki ikkalasimi? Sahifalanadimi? `attendance` qiymati nima (mantiqiy, son, matn)? Guruh jadvalida `EXCUSED` belgisi keladimi?
- **Frontend hozir:** jamlanma bo'lmasa qatorlardan hisoblaydi (sahifalangan bo'lsa noto'g'ri). Guruh jadvali faqat PRESENT/ABSENT ni taniydi.
- **Rasm:** har biri uchun ochilgan 200 javob.

### 15. Ro'yxatlar va qarz tahriri
- **Endpointlar:** `GET /students`, `GET /users`, `PATCH /finance/debt/{studentId}/{groupId}`.
- **Swagger'dan aniq (2026-12-15):** `PATCH /finance/debt/{studentId}/{groupId}` JSON: `amount` (namunada 500000), `reason`, `month` (turi faqat "string", format yozilmagan). Javob 200, tana yo'q. `POST /students` multipart: `name`*, `photo`, `gender`, `birthdate`, `email`, `phone`, `password`, `parentName`, `parentPhone`, `schoolName`, `location`, `passport`, `telegram`, `instagram`, `description`, `branchIds[]`, `tagIds[]`, `groupIds[]`.
- **Savol:** `search` ism, telefon yoki ikkalasi bo'yicha ishlaydimi? `meta` (total, totalPages) har doim keladimi (`GET /users` da yo'q)? `PATCH /finance/debt` dagi `month` formati `YYYY-MM` yoki `YYYY-MM-DD`? `amount: 0` yozuvni o'chiradimi? `POST /students` da `groupIds` berilsa, a'zolik qaysi holatda (PROBATION yoki ACTIVE) yaratiladi va to'lov hisobi boshlanadimi?
- **Frontend hozir:** `month` yuborilmasa tahrir keyingi oyga tushadi; "o'chirish" amount 0 bilan qilinadi (DELETE yo'q). `GET /users` da jami son faqat qaytgan qatorlar soni.
- **Rasm:** uchala endpointning Parameters va 200 namunasi.

---

## 2. Tezlashtirish uchun so'rovlar (server tomonida filtr)

Hozir quyidagi sahifalar butun ro'yxatni yuklab, brauzerda filtrlaydi. Quyidagilar qo'shilsa, frontend ularni serverga o'tkazadi:

| Endpoint | Hozir | Kerak |
|---|---|---|
| `GET /students` | A'zolik holati bo'yicha filtr yo'q (sinov/faol/muzlatilgan/chiqqan). Students sahifasi 3000 o'quvchi va 1000 tagacha a'zolikni yuklaydi. Har qatorda `studentGroupStatus` allaqachon bor. | `groupStatus` (PROBATION, ACTIVE, FROZEN, INACTIVE, DELETED) filtri. |
| `GET /finance/payments` | Guruh, kurs, o'qituvchi, summa, xodim filtri yo'q: butun davr yuklanadi. | `groupId`, `courseId`, `teacherId`, `amountFrom/To`, `createdById` filtrlari va ularni hisobga oladigan `/total`. |
| `GET /finance/debtors` | Guruh, holat, qarz summasi filtri yo'q: butun ro'yxat yuklanadi. | `groupId`, `studentStatus`, `debtFrom/To` filtrlari va `/total`. Qatorda o'quvchi holati. |
| `GET /students` qatori | `groups: [{id, name}]`. Students sahifasi kurs va dars vaqti uchun 300 tagacha guruhni alohida yuklaydi. | `groups` ichida `courseName` va `time`. |
| `GET /groups` | `status` (ACTIVE/INACTIVE), `courseId`, `teacherId`, `daysType`, `search` bor; saralash parametri yo'q. | `sortBy` / `sortOrder`. |

---

## 3. Frontendda 2026-12-15 da o'zgargan so'rovlar (serverga ta'siri)

Yangi yuk naqshlari haqida xabardor bo'ling:

- `GET /groups?status=INACTIVE` (arxiv ko'rinishi) va `GET /groups?status=ACTIVE` (faol ko'rinish, faol guruhlar ro'yxatlari). Server xato bersa yoki bo'sh qaytarsa, statussiz hamma guruhni o'qiydi.
- `GET /students?financeStatus=DEBTOR&limit=1000&branchId=...` (Qarzdorlar sahifasi, balans uchun). Oldin har qator uchun `GET /students/{id}` ketardi.
- `GET /finance/payments?...&includeInactive=true` (All payments). 400 bo'lsa, parametrsiz qayta so'raydi.

---

## 4. Frontend allaqachon aniq biladiganlar (qayta so'ramang)

- Bazaviy manzil `https://api.youngadults-crm.uz/api/v1`. Konvert `{success, message, data, meta}`, xato `{success:false, error, statusCode}`.
- Sarlavhalar: `Authorization: Bearer`, `x-branch-id`, `x-lang`.
- Pul qiymatlari decimal.js shaklida `{s, e, d}` keladi.
- Multipart: massiv maydonlari `name[]`; mantiqiy `false` yuborilmaydi.
- `POST /attendances` JSON qabul qiladi, multipart 400 beradi.
- `GET /students` `status` yuborilmasa faqat ACTIVE o'quvchilarni qaytaradi.
- `POST /groups/{id}/students/transfer` `reason` talab qiladi (400 tasdiqlangan).
- Student/course/room/branch/user o'chirishda bog'liq yozuv bo'lsa 409.
- `DELETE /student-groups/{id}` a'zolikni DELETED qiladi. `DELETE /finance/payments/{id}` to'lovni REFUNDED qiladi.
- `GET /finance/chart` oyiga bitta nuqta beradi.
- `GET /groups` `status` so'rovi faqat ACTIVE/INACTIVE.
- `POST /student-groups/{id}/unfreeze`: yagona maydon `endDate` (YYYY-MM-DD).
- `POST /student-groups/{id}/freeze`: `startDate`*, `endDate`, `reason`, `recalculate` (2026-12-15 Swagger).
- `PATCH /student-groups/{id}/status`: `status`*, `reason`, `reasonId`, `isAllGroup`, `studentDelete`; `recalculate` yo'q (2026-12-15 Swagger).
- `GET /student-groups`: `branchId`, `groupId`, `studentId`, `status`, `search` (ism yoki telefon), `page`, `limit`.
- `GET /finance/debtors/total` javobi `data.total` (2026-12-15 Swagger).
- `POST /finance/withdrawals` o'quvchi bilan bog'liq emas: `recipientName`*, `amount`*, `paymentMethodId`*, `branchId`*, `date`, `reason` (rahbar/ta'sischi kassadan pul olishi).

---

## 5. Javob shakli hech qachon ochilmagan yoki taxmin qilingan boshqa joylar

(Savol tartibi bo'yicha emas, xavfi pastroq.)

- **To'lov holatlari:** faqat REFUNDED tasdiqlangan. CANCELLED, FAILED, VOID, DECLINED, PENDING taxmin; holati bo'sh to'lov "bajarilgan" deb sanaladi.
- **Jami summalar:** `/debtors/total`, `/expenses/total`, `/payments/total`, `/withdrawals/total` kaliti `total ?? totalAmount ?? totalPayments ?? sum ?? amount` deb taxmin qilinadi.
- **Chek va kvitansiya:** `GET /finance/payments/{id}` jonli tasdiqlanmagan; chek raqami 5 xil nomdan, kassir faqat id; o'qituvchi va kurs narxi yo'q.
- **Xarajatlar:** qator shakli hujjatlashtirilmagan, yaratuvchi ~12 xil nomdan o'qiladi.
- **SMS:** `text` yoki `templateId` kerakmi noma'lum; `GET /sms/config` sozlanmaguncha 400 qaytaradi.
- **Leads:** kanban konverti, `create-group` tanasi, TEXTAREA maydon turi, `mapsTo` qiymatlari taxmin; eslatma (reminder) uchun endpoint yo'q.
- **Sozlamalar:** `PUT /settings` to'liq almashtirishmi yoki qisman yangilashmi, noma'lum.
- **Dashboard:** statistika kalitlarining uzun va qisqa nomlari ikkalasi ham qo'llab-quvvatlanadi.
- **Kurslar:** `x-branch-id: all` CEO bo'lmagan rollar uchun rad etilishi mumkin.
- **Chegirmalar, ta'tillar:** `affectsPayment` yozilmaydi, hisob-kitobga ta'siri noma'lum. Kutilmagan shakldagi bitta chegirma qatori butun ro'yxatni buzadi.
- **Teglar, filiallar, foydalanuvchilar:** multipart bo'sh ro'yxatni ifodalay olmaydi, shuning uchun teg yoki filialni tozalab bo'lmaydi.
- **Login:** telefon/email saqlanish formati noma'lum, 401/404 da bir necha yozuvni sinaydi (blokirovka xavfi).
