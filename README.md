# Listing Lookup

เว็บภาษาไทยสำหรับวางลิงก์หน้าสินค้า eBay หรือกรอก Item ID แล้วแสดงรายละเอียดจาก Browse API ลิงก์รูปแบบ /itm/ รองรับรหัสตัวเลือกสินค้าในพารามิเตอร์ var เลข Item ID ที่กรอกโดยตรงใช้ตลาด eBay US

## เริ่มใช้งาน

ใช้ Node.js 22 ขึ้นไป

1. สร้างคีย์แอปที่ [eBay Developer Program](https://developer.ebay.com/my/keys)
2. คัดลอก .env.example เป็น .env แล้วตั้ง EBAY_CLIENT_ID เป็น App ID และ EBAY_CLIENT_SECRET เป็น Cert ID
3. ค่า EBAY_ENV เริ่มต้นเป็น production สำหรับสินค้าจริง หากใช้คีย์ Sandbox ให้ตั้ง sandbox และใช้ Item ID ใน Sandbox
4. รัน `node --env-file-if-exists=.env server.mjs` แล้วเปิด http://localhost:3000 จากเครื่องที่รันเว็บ
5. หากยังไม่มีคีย์ กด “ดูผลลัพธ์ตัวอย่าง” เพื่อทดลองหน้าผลลัพธ์

เซิร์ฟเวอร์ขอ Application Access Token ด้วย OAuth 2.0 Client Credentials เก็บไว้ในหน่วยความจำจนใกล้หมดอายุ และส่งให้ Browse API ฝั่งเซิร์ฟเวอร์ ตัวเว็บไม่รับหรือส่งคืนค่าคีย์และ Access Token หาก eBay ตอบ 403 ให้ตรวจสอบว่าแอปได้รับสิทธิ์ Browse API ในสภาพแวดล้อมที่เลือก

- [OAuth client credentials grant](https://developer.ebay.com/api-docs/static/oauth-client-credentials-grant.html)
- [Browse API getItemByLegacyId](https://developer.ebay.com/api-docs/buy/browse/resources/item/methods/getItemByLegacyId)
