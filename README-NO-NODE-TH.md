# ขึ้นระบบโดยไม่ต้องลงโปรแกรม (ทำผ่านเบราว์เซอร์ล้วน)

หลักการ: อัปโหลดไฟล์ขึ้น GitHub → ให้ Cloudflare ดึงไปสร้างและเปิดเว็บให้เอง

## A. GitHub
1. เข้า github.com ล็อกอิน → กด **+** มุมขวาบน → **New repository** → ชื่อ `bkk-china-link` → เลือก **Private** → Create repository
2. แตกไฟล์ zip ในเครื่อง แล้วเปิดโฟลเดอร์ `BKK-YIWU-LINK-deploy`
3. ในหน้า repo กด **uploading an existing file** → ลาก **ไฟล์และโฟลเดอร์ทั้งหมดข้างใน** (ไม่ใช่ตัวโฟลเดอร์นอก) มาวาง รอจนอัปโหลดครบ (ราว 75 ไฟล์ ซึ่งไม่เกินเพดาน 100 ไฟล์ต่อครั้ง) → กด **Commit changes**
   ตรวจว่าในหน้า repo เห็น `wrangler.toml`, `package.json`, โฟลเดอร์ `worker`, `web`, `drizzle` ที่ระดับบนสุด

## B. Cloudflare — ฐานข้อมูล
4. สมัคร/ล็อกอิน dash.cloudflare.com → เมนูซ้าย **Storage & databases → D1 SQL database → Create database** → ชื่อ `bkk-china-link` → Create
5. เข้าฐานข้อมูลที่สร้าง → จดค่า **Database ID** (ยาวๆ) แล้วเปิดแท็บ **Console**
6. เปิดไฟล์ในโฟลเดอร์ `drizzle` ด้วย Notepad **ทีละไฟล์ตามลำดับ** `0000` → `0001` → `0002` → `0003` → `0004` → `0005` คัดลอกทั้งไฟล์ วางใน Console กด **Execute** ทุกไฟล์ต้องขึ้นว่าสำเร็จก่อนไปไฟล์ถัดไป (ถ้า error ส่งภาพหน้าจอให้ผม)

## C. แก้ค่าตั้งใน GitHub
7. ใน repo กดไฟล์ `wrangler.toml` → ไอคอนดินสอ (Edit) → แทนที่ `REPLACE_WITH_DATABASE_ID` ด้วยค่าจากข้อ 5 และแก้ `OWNER_EMAILS` เป็นอีเมลของคุณ → **Commit changes**

## D. Cloudflare — สร้างเว็บจาก GitHub
8. **Workers & Pages → Create → Import a repository (Connect to Git)** → อนุญาตให้เข้าถึง repo `bkk-china-link` → ตั้งค่า:
   - Project/Worker name: `bkk-china-link` (ต้องตรงกับ `name` ใน wrangler.toml)
   - Build command: `node scripts/build.mjs`
   - Deploy command: `npx wrangler deploy`
   → Save and Deploy รอจนเขียวแล้วจดลิงก์ `https://bkk-china-link.xxx.workers.dev` (เปิดแล้วขึ้น 401 = ปกติ)

## E. ตั้งล็อกอิน (Access) แล้วใส่ค่ากลับ
9. ทำตามขั้น 7 ใน README-DEPLOY-TH.md (Zero Trust → Access → Self-hosted) แล้วนำ AUD Tag และ Team domain ไปแก้ใน `wrangler.toml` บน GitHub (Edit → Commit) Cloudflare จะ deploy ใหม่ให้อัตโนมัติ
10. ทดสอบตามขั้น 9–10 ใน README-DEPLOY-TH.md

---
## อัปเดต: ระบบล็อกอินในแอป (ไม่ใช้ Cloudflare Access)
- `AUTH_MODE="session"` ใน `wrangler.toml` = ล็อกอินด้วยอีเมล+รหัสผ่านในแอปเอง (จำ 30 วัน)
- ต้องรัน `drizzle/0006_auth.sql` บน D1 หนึ่งครั้ง
- สมัครครั้งแรกต้องใช้ `SIGNUP_CODE` (รหัสเชิญ) — เก็บเป็นความลับ ตั้งเป็น **Secret** ใน Cloudflare (Settings → Variables and Secrets) ไม่เก็บใน `wrangler.toml` ถ้ายังไม่ตั้ง จะสมัครสมาชิกใหม่ไม่ได้ (ปิดไว้เพื่อความปลอดภัย)
- เจ้าของ (`OWNER_EMAILS`) กดปุ่ม "ตั้งรหัสผ่านใหม่" ให้สมาชิกที่ลืมรหัสได้

## โหมดเปิดใช้โดยไม่ต้อง login (AUTH_MODE=open)
ตอนนี้ตั้ง `AUTH_MODE = "open"` ใน `wrangler.toml`: ทุกคนที่มีลิงก์เข้าแอปได้ทันทีในฐานะเจ้าของ (เห็นและแก้ข้อมูลได้ทุกหน้า) แต่ยังมีปุ่ม "เข้าสู่ระบบด้วยบัญชีอื่น" ในหน้า "บัญชีของฉัน" สำหรับ Vendor หรือสมาชิก
ต้องการกลับมาบังคับ login ให้เปลี่ยนเป็น `AUTH_MODE = "session"` — ห้ามแจกลิงก์ให้คนที่ไม่ไว้ใจขณะอยู่ในโหมด open


## หน้า Login ใหม่ (AUTH_MODE = session)
- เว็บบังคับ login ทุกคน: เลือก HOMEPRO หรือ VENDOR → เข้าสู่ระบบ / สมัครสมาชิก
- สมัคร HomePro ต้องใช้อีเมล @homepro.co.th (ยกเว้นอีเมลใน OWNER_EMAILS) · สมัคร Vendor กรอกชื่อ นามสกุล ตำแหน่ง ชื่อบริษัทเป็นภาษาอังกฤษ
- ไม่ต้องใช้รหัสเชิญ (SIGNUP_CODE) สำหรับการสมัครแบบใหม่ — Admin อนุมัติเป็นด่านสุดท้าย
- เมื่อ Admin กด Approve Vendor ชื่อบริษัทจะถูกเพิ่มในรายชื่อ Vendor ทุกจุดอัตโนมัติ
- ตารางใหม่ `signup_profiles` ถูกสร้างอัตโนมัติเมื่อใช้งานครั้งแรก (ไม่ต้องรันไฟล์ SQL เอง; ไฟล์ drizzle/0007 มีไว้ให้ตรงกัน)
- ถ้าลืมรหัสผ่านเจ้าของ: เปลี่ยน AUTH_MODE กลับเป็น "open" ใน wrangler.toml ชั่วคราว แล้วเข้าหน้า Admin ตั้งรหัสใหม่
