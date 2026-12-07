import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const sandbox = process.env.EBAY_ENV === 'sandbox'
const api = sandbox ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com'
const clientId = process.env.EBAY_CLIENT_ID
const clientSecret = process.env.EBAY_CLIENT_SECRET
const markets = {
  com: 'US', 'co.uk': 'GB', de: 'DE', fr: 'FR', it: 'IT', es: 'ES',
  ca: 'CA', 'com.au': 'AU', at: 'AT', ch: 'CH', ie: 'IE',
  nl: 'NL', 'com.sg': 'SG', 'com.hk': 'HK', 'com.my': 'MY', ph: 'PH',
}
let token, pendingToken

class LookupError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function parseListing(value) {
  if (/^\d{9,15}$/.test(value)) return { id: value, market: 'US' }
  let url
  try { url = new URL(value) } catch {
    throw new LookupError(400, 'กรุณาวางลิงก์สินค้า eBay หรือกรอกเลข Item ID')
  }
  const host = url.hostname.match(/^(?:(?:www|m)\.)?(?:sandbox\.)?ebay\.(.+)$/i)
  const market = host && Object.hasOwn(markets, host[1]) && markets[host[1]]
  const id = url.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d{9,15})\/?$/)?.[1]
  const variation = url.searchParams.get('var')
  if (!market || !id || !['http:', 'https:'].includes(url.protocol) ||
      url.username || url.password || (variation && !/^\d{1,20}$/.test(variation))) {
    throw new LookupError(400, 'ใช้ลิงก์หน้าสินค้า eBay ที่มี /itm/ หรือกรอกเลข Item ID')
  }
  return { id, market, variation }
}

async function requestToken() {
  const response = await fetch(api + '/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      scope: 'https://api.ebay.com/oauth/api_scope',
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) {
    throw new LookupError(502, 'ขอ Access Token จาก eBay ไม่สำเร็จ กรุณาตรวจสอบ App ID, Cert ID และสภาพแวดล้อม')
  }
  const data = await response.json()
  if (!data.access_token || !Number.isFinite(Number(data.expires_in))) throw new Error('Invalid OAuth response')
  token = { value: data.access_token, expires: Date.now() + Number(data.expires_in) * 1000 }
  return token.value
}

async function accessToken() {
  if (!clientId || !clientSecret) {
    throw new LookupError(503, 'ยังไม่ได้ตั้งค่า App ID และ Cert ID สำหรับดึงสินค้าจริง ลองดูข้อมูลตัวอย่างได้')
  }
  if (token?.expires > Date.now() + 60000) return token.value
  pendingToken ??= requestToken().finally(() => { pendingToken = undefined })
  return pendingToken
}

async function listing({ id, market, variation }) {
  const url = new URL(api + '/buy/browse/v1/item/get_item_by_legacy_id')
  url.searchParams.set('legacy_item_id', id)
  if (variation) url.searchParams.set('legacy_variation_id', variation)

  async function get(bearer) {
    return fetch(url, {
      headers: { Authorization: 'Bearer ' + bearer, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_' + market },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
  }

  const bearer = await accessToken()
  let response = await get(bearer)
  if (response.status === 401) {
    await response.body?.cancel()
    if (token?.value === bearer) token = undefined
    response = await get(await accessToken())
  }
  if (!response.ok) {
    await response.body?.cancel()
    switch (response.status) {
      case 400: throw new LookupError(400, 'eBay ไม่รองรับรายละเอียดของลิงก์สินค้านี้')
      case 403: throw new LookupError(502, 'eBay ปฏิเสธสิทธิ์ Browse API กรุณาตรวจสอบสิทธิ์ของแอป')
      case 404: throw new LookupError(404, 'ไม่พบสินค้าใน eBay ลองตรวจสอบเลขสินค้าและตลาดของลิงก์')
      case 429: throw new LookupError(429, 'ถึงขีดจำกัดการเรียก eBay API กรุณาลองใหม่ภายหลัง')
      default: throw new LookupError(502, 'eBay ส่งข้อมูลสินค้าไม่สำเร็จ กรุณาลองใหม่')
    }
  }
  const item = await response.json()
  return {
    id, title: item.title, price: item.price, condition: item.condition,
    image: item.image?.imageUrl, seller: item.seller?.username,
    description: item.shortDescription, link: item.itemWebUrl,
  }
}

const assets = new Map(await Promise.all([
  ['/', 'index.html', 'text/html'],
  ['/app.js', 'app.js', 'text/javascript'],
  ['/style.css', 'style.css', 'text/css'],
].map(async ([route, file, type]) => [
  route, { type: type + '; charset=utf-8', body: await readFile(new URL('./public/' + file, import.meta.url)) },
])))

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  if (request.method !== 'GET') return json(response, 405, { error: 'Method not allowed' })
  try {
    const url = new URL(request.url, 'http://localhost')
    const asset = assets.get(url.pathname)
    if (asset) {
      response.writeHead(200, { 'Content-Type': asset.type })
      return response.end(asset.body)
    }
    if (url.pathname !== '/api/listing') return json(response, 404, { error: 'ไม่พบหน้านี้' })
    const value = (url.searchParams.get('q') ?? '').trim()
    if (value.length > 2048) throw new LookupError(400, 'ลิงก์ยาวเกินไป')
    json(response, 200, await listing(parseListing(value)))
  } catch (error) {
    if (error instanceof LookupError) return json(response, error.status, { error: error.message })
    json(response, 502, { error: 'เชื่อมต่อ eBay ไม่สำเร็จ กรุณาลองใหม่' })
  }
}).listen(Number(process.env.PORT || 3000), '0.0.0.0')
