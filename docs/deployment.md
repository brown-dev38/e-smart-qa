# การติดตั้ง e-SMART QA บน Windows Server (IIS + pm2)

ภาพรวม: ผู้ใช้ → **IIS (HTTPS)** → reverse proxy → **Next.js บน 127.0.0.1:3103** (รันด้วย pm2) → MySQL
ไฟล์แนบเก็บนอกโฟลเดอร์โค้ดที่ `C:\data\e-smart-qa\storage`

| สิ่งที่ใช้ | ตำแหน่ง |
| --- | --- |
| โค้ดโปรเจค | เช่น `C:\apps\e-smart-qa` |
| เว็บไซต์ IIS (มีแค่ web.config + หน้าปิดปรับปรุง) | เช่น `C:\inetpub\e-smart-qa` |
| ไฟล์แนบ | `C:\data\e-smart-qa\storage\qa-documents`, `...\work-documents` |
| log ของ pm2 | `C:\data\e-smart-qa\logs` |
| พอร์ตแอป | `3103` (ฟังเฉพาะ 127.0.0.1) |

---

## 1. สิ่งที่ต้องมีบนเครื่อง (ครั้งแรกครั้งเดียว)

1. **Node.js 22.13 ขึ้นไป** (แนะนำ 24 LTS) และ `npm i -g pm2`
2. **MySQL 8.4 LTS** (แนะนำ) สร้างฐานข้อมูลและบัญชีเฉพาะ อย่าใช้ root:
   ```sql
   CREATE DATABASE `e-smart-qa` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'e_smart_qa'@'127.0.0.1' IDENTIFIED BY '<รหัสผ่านยาวๆ>';
   GRANT ALL PRIVILEGES ON `e-smart-qa`.* TO 'e_smart_qa'@'127.0.0.1';
   ```
3. **IIS** พร้อมโมดูล **URL Rewrite** และ **Application Request Routing (ARR)**
   - IIS Manager → ชื่อเซิร์ฟเวอร์ → Application Request Routing Cache → Server Proxy Settings
     - ติ๊ก **Enable proxy**
     - **ไม่ติ๊ก** Reverse rewrite host in response headers
     - Time-out: `120` วินาที (อัปโหลดไฟล์ใหญ่)
     - Response buffer threshold: `0` (ให้ส่งไฟล์ดาวน์โหลดแบบ stream)
   - ให้ IIS ส่ง Host เดิมไปให้แอป (จำเป็นต่อการ login):
     ```bat
     %windir%\system32\inetsrv\appcmd.exe set config -section:system.webServer/proxy /preserveHostHeader:"True" /commit:apphost
     ```
   - อนุญาต server variables ที่ web.config ใช้ (ต้องตั้งที่ระดับเซิร์ฟเวอร์ ถ้าใส่ใน web.config จะเกิด 500.19):
     ```bat
     %windir%\system32\inetsrv\appcmd.exe set config -section:system.webServer/rewrite/allowedServerVariables /+"[name='HTTP_X_FORWARDED_PROTO']" /+"[name='HTTP_X_FORWARDED_HOST']" /commit:apphost
     ```
4. สร้างโฟลเดอร์ข้อมูล:
   ```bat
   mkdir C:\data\e-smart-qa\storage\qa-documents
   mkdir C:\data\e-smart-qa\storage\work-documents
   mkdir C:\data\e-smart-qa\logs
   ```
   ให้บัญชีที่รัน pm2 มีสิทธิ์ Modify ที่ `C:\data\e-smart-qa` (IIS ไม่ต้องมีสิทธิ์โฟลเดอร์นี้)

## 2. ตั้งค่าเว็บไซต์ IIS

1. สร้าง Site ใหม่ ชี้ Physical path ไปที่ `C:\inetpub\e-smart-qa` ผูก binding **https** พร้อมใบรับรอง
   (ถ้ามี binding http ให้ redirect ไป https)
2. คัดลอก 2 ไฟล์จาก `deploy\iis\` ไปไว้ในโฟลเดอร์นั้น: `web.config`, `maintenance.html`
   (โลโก้ฝังอยู่ในไฟล์ HTML แล้ว จึงแสดงได้ทุก URL และเปิดดูไฟล์ตรงจากเครื่องก็เห็น)
3. ตั้ง Application Pool เป็น **No Managed Code**

web.config ส่งทุกคำขอไปที่ `http://127.0.0.1:3103` ใส่ HSTS, ซ่อน header ของเซิร์ฟเวอร์ และจำกัดขนาดอัปโหลด 25 MB

## 3. ติดตั้งแอป (ครั้งแรก)

```bat
cd C:\apps\e-smart-qa
copy .env.production.example .env.production
```
แก้ `.env.production`:
- `DATABASE_URL` → บัญชี MySQL จากข้อ 1
- `NEXTAUTH_URL` → ที่อยู่ https จริงที่ผู้ใช้เปิด (ไม่มี `/` ท้าย)
- `NEXTAUTH_SECRET` → **สร้างใหม่** ห้ามใช้ค่าจากเครื่อง dev:
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
- `STORAGE_ROOT` → `C:\data\e-smart-qa\storage`

จากนั้น:
```bat
npm ci
npm run build
node --env-file=.env.production node_modules/prisma/build/index.js migrate deploy
```

### นำข้อมูลเข้าครั้งแรก

ไฟล์ `prisma\seed-data\initial-data.json` มีข้อมูลทุกตาราง **ยกเว้น audit_logs**
(มี password hash ของผู้ใช้ จึงไม่อยู่ใน git ให้คัดลอกไปที่เซิร์ฟเวอร์เอง และลบทิ้งหลังนำเข้าเสร็จ)

```bat
REM ตรวจอย่างเดียว ไม่เขียนข้อมูล
node --env-file=.env.production prisma/import-initial-data.mjs
REM นำเข้าจริง
node --env-file=.env.production prisma/import-initial-data.mjs --apply
```
สคริปต์จะไม่ยอมเขียนถ้าฐานข้อมูลมีข้อมูลอยู่แล้ว หรือ migration ไม่ตรงกับไฟล์ และทำทั้งหมดใน transaction เดียว
(ผิดพลาดตรงไหนจะไม่มีข้อมูลค้าง)

ถ้าต้องการสร้างไฟล์ใหม่จากเครื่อง dev: `node prisma/export-initial-data.mjs`

### ย้ายไฟล์แนบ

คัดลอกไฟล์จากเครื่อง dev ไปที่เซิร์ฟเวอร์ (ฐานข้อมูลเก็บเป็น `storage/<area>/<ชื่อไฟล์>` จึงไม่ต้องแก้ข้อมูล):
```bat
robocopy <dev>\e-smart-qa\storage\qa-documents   C:\data\e-smart-qa\storage\qa-documents   /E
robocopy <dev>\e-smart-qa\storage\work-documents C:\data\e-smart-qa\storage\work-documents /E
```
ถ้ามีไฟล์เก่าใน `public\uploads\...` ระบบยังเปิดได้ (อ่านผ่าน API ที่ต้อง login เท่านั้น เข้าตรง URL จะได้ 404)

### เริ่มแอปด้วย pm2

```bat
pm2 start ecosystem.config.cjs
pm2 save
pm2 logs e-smart-qa
```
ให้ pm2 เริ่มเองหลังรีบูต: `pm2 startup` ใช้กับ Windows ไม่ได้ ให้ติดตั้งเป็น Windows Service ด้วย
[pm2-installer](https://github.com/jessety/pm2-installer) (หรือ Task Scheduler รัน `pm2 resurrect` ตอนเปิดเครื่อง)

ตรวจ: เปิด `https://<โดเมน>` ต้องเด้งไปหน้า login

### ถ้าเปิดเว็บแล้วขึ้น Internal Server Error

ดู `pm2 logs e-smart-qa --lines 100` ถ้าเจอ `pool failed to retrieve a connection from pool (active=0 idle=0)`
แปลว่าแอปต่อ MySQL ไม่ได้เลย ตรวจหาสาเหตุจริงด้วยคำสั่งนี้ (รันในโฟลเดอร์โค้ด):
```bat
node --env-file=.env.production -e "const u=new URL(process.env.DATABASE_URL);require('mariadb').createConnection({host:u.hostname,port:+u.port||3306,user:decodeURIComponent(u.username),password:decodeURIComponent(u.password),database:decodeURIComponent(u.pathname.slice(1)),allowPublicKeyRetrieval:true}).then(c=>{console.log('OK');return c.end()},e=>console.error(e.code,e.message))"
```
- `ER_ACCESS_DENIED_ERROR` → ชื่อผู้ใช้/รหัสผ่านผิด หรือรหัสผ่านมีอักขระพิเศษที่ยังไม่ได้ encode ใน URL
- `ER_BAD_DB_ERROR` → ชื่อฐานข้อมูลผิด / ยังไม่ได้สร้าง
- `ECONNREFUSED` → MySQL ไม่ได้รัน หรือพอร์ตไม่ใช่ 3306
- ขึ้น `OK` แต่แอปยังต่อไม่ได้ → ใช้โค้ดเวอร์ชันล่าสุด (แอปใส่ `allowPublicKeyRetrieval=true` ให้เองเมื่อ MySQL อยู่เครื่องเดียวกัน)

แก้ `.env.production` แล้วต้อง `pm2 restart e-smart-qa` ทุกครั้ง

## 4. ปิดปรับปรุงระบบ

- **ปิดเอง**: IIS Manager → site → URL Rewrite → rule **Maintenance** → *Enable Rule*
  ทุกหน้าจะแสดง `maintenance.html` (หน้าจะรีเฟรชเองทุก 60 วินาที) เสร็จแล้ว *Disable Rule*
- **อัตโนมัติ**: ถ้าแอปหยุด (`pm2 stop`) หรือล่ม IIS ได้ 502/503 และแสดงหน้าปิดปรับปรุงให้เอง

## 5. อัปเดตเวอร์ชัน

```bat
REM 1) เปิด rule Maintenance ใน IIS
cd C:\apps\e-smart-qa
REM 2) สำรองฐานข้อมูล
mysqldump -u root -p e-smart-qa > C:\data\e-smart-qa\backup-%date:~-4%%date:~3,2%%date:~0,2%.sql
REM 3) วางโค้ดใหม่ (git pull หรือคัดลอก) แล้ว
npm ci
npm run build
node --env-file=.env.production node_modules/prisma/build/index.js migrate deploy
pm2 restart e-smart-qa
REM 4) ปิด rule Maintenance
```
สำรอง `C:\data\e-smart-qa\storage` คู่กับฐานข้อมูลเป็นประจำ

## 6. การทดสอบ

```bat
REM unit test (ไม่ต้องใช้ฐานข้อมูล; test DB/HTTP จะถูกข้ามถ้าไม่ได้ตั้งตัวแปรด้านล่าง)
node --test tests/*.test.mjs

REM integration กับฐานข้อมูล (ใช้ฐานข้อมูลทดสอบแยก อย่าใช้ฐานจริง)
set RUN_DB_TESTS=1
node --env-file=<test.env> --test --test-concurrency=1 tests/*.integration.test.mjs

REM HTTP test: รัน next start บนฐานทดสอบก่อน แล้วระบุ URL และ manifest ของ build จริง
set RUN_HTTP_TESTS=1
set NEXT_TEST_URL=http://localhost:3199
set NEXT_TEST_MANIFEST=.next/server/server-reference-manifest.json
node --env-file=<test.env> --test --test-concurrency=1 tests/*.http.test.mjs
```

## 7. ความปลอดภัยที่ตั้งไว้แล้ว

- Next.js 16.4.6 (แก้ช่องโหว่ RCE ที่ประกาศในรุ่น 16.0–16.4.4), `npm audit` = 0
- login ผิด 5 ครั้งต่อชื่อผู้ใช้ หรือ 30 ครั้งต่อ IP ใน 15 นาที → ล็อก 15 นาที, session หมดอายุ 12 ชั่วโมง
- header: X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, CSP frame-ancestors, HSTS
- ไฟล์แนบอยู่นอกเว็บรูท ดาวน์โหลดได้ผ่าน API ที่ต้อง login เท่านั้น
- แอปฟังเฉพาะ 127.0.0.1 ภายนอกเข้าพอร์ต 3103 ตรงไม่ได้ (ปิดพอร์ตนี้ใน firewall ด้วย)
